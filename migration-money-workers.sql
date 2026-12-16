-- Workers & salaries, the daily InstaPay/cash sheet, monthly costs, and how suppliers were paid.
create table if not exists workers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  salary numeric(12,2) not null default 0,          -- monthly
  start_time time, end_time time,                    -- usual hours
  day_off int,                                       -- 0=Sunday … 6=Saturday, null = none
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references workers(id) on delete cascade,
  day date not null,
  status text not null default 'worked' check (status in ('worked','off','absent')),
  time_in time, time_out time,
  deduction numeric(12,2),            -- null = worked out from the lateness rules
  bonus numeric(12,2) not null default 0,
  advance numeric(12,2) not null default 0,
  note text,
  updated_at timestamptz not null default now(),
  unique (worker_id, day)
);
create table if not exists monthly_costs (
  id uuid primary key default gen_random_uuid(),
  month date not null,                -- first day of the month
  name text not null,
  amount numeric(12,2) not null default 0,
  note text,
  created_at timestamptz not null default now()
);
create table if not exists money_days (
  day date primary key,
  insta_in numeric(12,2),             -- null = the till's InstaPay sales for the day
  cash_in numeric(12,2),              -- null = the till's cash sales for the day
  collected boolean not null default false,
  note text,
  updated_at timestamptz not null default now()
);
create table if not exists money_moves (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  method text not null default 'instapay' check (method in ('instapay','cash')),
  direction text not null default 'out' check (direction in ('in','out')),
  amount numeric(12,2) not null,
  note text,
  created_at timestamptz not null default now()
);
alter table purchases add column if not exists paid_method text not null default 'cash';
alter table supplier_payments add column if not exists method text not null default 'cash';
alter table supplier_payments add column if not exists paid_on date;

do $$ declare t text; begin
  foreach t in array array['workers','attendance','monthly_costs','money_days','money_moves'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists owner_all on %I', t);
    execute format('create policy owner_all on %I for all to authenticated using (is_owner()) with check (is_owner())', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- Delivery payment now keeps the delivery date and how it was paid (cash or InstaPay).
create or replace function record_purchase(p jsonb) returns jsonb language plpgsql as $$
declare
  pid uuid := coalesce(nullif(p->>'id','')::uuid, gen_random_uuid());
  it jsonb; pcs numeric; ppc numeric; tot numeric := 0;
  v_at timestamptz := coalesce((p->>'created_at')::timestamptz, now());
  meth text := case when p->>'paid_method' = 'instapay' then 'instapay' else 'cash' end;
begin
  if exists (select 1 from purchases where id = pid) then
    return jsonb_build_object('status','duplicate','id',pid);
  end if;
  insert into purchases(id, supplier_id, created_at, note, staff_id, paid_method)
  values (pid, (p->>'supplier_id')::uuid, v_at, p->>'note', nullif(p->>'staff_id','')::uuid, meth);
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    select coalesce(nullif(pieces_per_carton,0),1) into ppc from products where id = (it->>'product_id')::uuid;
    pcs := coalesce((it->>'cartons')::numeric,0) * ppc + coalesce((it->>'pieces')::numeric,0);
    insert into purchase_items(purchase_id, product_id, cartons, pieces, carton_cost, total_pieces, line_total)
    values (pid, (it->>'product_id')::uuid, coalesce((it->>'cartons')::numeric,0), coalesce((it->>'pieces')::numeric,0),
            coalesce((it->>'carton_cost')::numeric,0), pcs,
            coalesce((it->>'line_total')::numeric, coalesce((it->>'cartons')::numeric,0)*coalesce((it->>'carton_cost')::numeric,0)));
    tot := tot + coalesce((it->>'line_total')::numeric, coalesce((it->>'cartons')::numeric,0)*coalesce((it->>'carton_cost')::numeric,0));
    insert into stock_moves(product_id, qty_change, reason, ref_id, unit_cost, staff_id)
    values ((it->>'product_id')::uuid, pcs, 'purchase', pid,
            case when coalesce((it->>'carton_cost')::numeric,0) > 0 then (it->>'carton_cost')::numeric / ppc end,
            nullif(p->>'staff_id','')::uuid);
    if coalesce((it->>'carton_cost')::numeric,0) > 0 then
      update products set cost = round((it->>'carton_cost')::numeric / ppc, 4) where id = (it->>'product_id')::uuid;
    end if;
  end loop;
  update purchases set total = tot where id = pid;
  if coalesce((p->>'paid')::numeric,0) > 0 then
    insert into supplier_payments(supplier_id, purchase_id, amount, note, created_at, method, paid_on)
    values ((p->>'supplier_id')::uuid, pid, (p->>'paid')::numeric, 'Paid on delivery', v_at, meth, (v_at at time zone 'Africa/Cairo')::date);
  end if;
  return jsonb_build_object('status','ok','id',pid,'total',tot);
end $$;
revoke execute on function record_purchase(jsonb) from anon, public;
grant execute on function record_purchase(jsonb) to authenticated;
select 'money & workers ready' as result;
