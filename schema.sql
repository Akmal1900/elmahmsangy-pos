-- Elmahmsangy POS: database setup. Safe to run more than once.

create extension if not exists pgcrypto;

-- ---------- Master data ----------
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_en text,
  sort int default 0,
  created_at timestamptz default now()
);

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  notes text,
  created_at timestamptz default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_en text,
  sku text,
  barcode text,
  category_id uuid references categories(id) on delete set null,
  supplier_id uuid references suppliers(id) on delete set null,
  price numeric(12,2) not null default 0,          -- per piece, or per kg when unit = 'kg'
  cost numeric(12,4) not null default 0,           -- per piece / per kg
  unit text not null default 'piece' check (unit in ('piece','kg')),
  pieces_per_carton numeric(12,3) default 1,
  min_stock numeric(12,3) default 0,
  stock numeric(14,3) not null default 0,
  track_stock boolean not null default true,
  is_cafe boolean not null default false,          -- made-to-order drink: stock comes from its recipe
  is_ingredient boolean not null default false,    -- beans, cups, sugar... not sold at the till
  image_url text,
  active boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists products_barcode_idx on products(barcode);

create table if not exists product_options (      -- café options: size, sugar, extra shot
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  group_name text not null,
  name text not null,
  price_delta numeric(12,2) not null default 0,
  sort int default 0
);

create table if not exists recipes (               -- 1 coffee = 9 g beans + 1 cup + 10 g sugar
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  ingredient_id uuid not null references products(id) on delete restrict,
  qty numeric(12,4) not null
);

create table if not exists price_history (
  id bigint generated always as identity primary key,
  product_id uuid references products(id) on delete cascade,
  old_price numeric(12,2),
  new_price numeric(12,2),
  old_cost numeric(12,4),
  new_cost numeric(12,4),
  changed_at timestamptz default now()
);

create table if not exists staff (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pin_hash text not null,
  role text not null default 'cashier' check (role in ('owner','cashier')),
  active boolean not null default true,
  created_at timestamptz default now()
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text,
  phone text unique,
  points numeric(12,2) not null default 0,
  created_at timestamptz default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb
);

-- ---------- Offers ----------
create table if not exists offers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('percent','amount','bundle','buy_get')),
  value numeric(12,2) default 0,                   -- percent off, or pounds off, or bundle price
  target_type text not null default 'product' check (target_type in ('all','category','product')),
  target_ids uuid[] default '{}',
  buy_qty int,                                     -- buy_get: buy X ...
  get_qty int,                                     -- ... get Y free
  bundle jsonb,                                    -- bundle: [{product_id, qty}]
  starts_at timestamptz,
  ends_at timestamptz,
  weekdays int[],                                  -- 0 = Sunday ... 6 = Saturday; empty = every day
  active boolean not null default true,
  created_at timestamptz default now()
);

-- ---------- Shifts, sales, returns, exchanges ----------
create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references staff(id),
  device text,
  opened_at timestamptz not null default now(),
  opening_cash numeric(12,2) not null default 0,
  closed_at timestamptz,
  expected_cash numeric(12,2),
  counted_cash numeric(12,2),
  note text
);

create table if not exists sales (
  id uuid primary key,                             -- made on the till, so offline sales sync once
  bill_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  kind text not null default 'sale' check (kind in ('sale','return','exchange')),
  payment text not null default 'cash' check (payment in ('cash','instapay')),
  staff_id uuid references staff(id),
  shift_id uuid references shifts(id),
  device text,
  customer_id uuid references customers(id),
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,          -- negative = money given back to the customer
  paid numeric(12,2),
  change_due numeric(12,2),
  points_earned numeric(12,2) default 0,
  points_used numeric(12,2) default 0,
  note text,
  synced_at timestamptz default now()
);
create index if not exists sales_created_idx on sales(created_at);

create table if not exists sale_items (
  id bigint generated always as identity primary key,
  sale_id uuid not null references sales(id) on delete cascade,
  product_id uuid references products(id),
  name text,
  qty numeric(12,3) not null,                      -- negative for items coming back
  unit_price numeric(12,2) not null,
  unit_cost numeric(12,4) not null default 0,
  discount numeric(12,2) not null default 0,
  options jsonb,
  line_total numeric(12,2) not null
);
create index if not exists sale_items_sale_idx on sale_items(sale_id);
create index if not exists sale_items_product_idx on sale_items(product_id);

-- ---------- Stock ----------
create table if not exists stock_moves (
  id bigint generated always as identity primary key,
  product_id uuid not null references products(id) on delete cascade,
  qty_change numeric(14,3) not null,
  reason text not null check (reason in ('sale','return','exchange','purchase','purchase_cancel','supplier_return','waste','adjust','count','import')),
  ref_id uuid,
  unit_cost numeric(12,4),
  note text,
  staff_id uuid references staff(id),
  created_at timestamptz not null default now()
);
create index if not exists stock_moves_product_idx on stock_moves(product_id, created_at);

create or replace function apply_stock_move() returns trigger language plpgsql as $$
begin
  update products set stock = stock + new.qty_change, updated_at = now() where id = new.product_id;
  return new;
end $$;
drop trigger if exists stock_moves_apply on stock_moves;
create trigger stock_moves_apply after insert on stock_moves for each row execute function apply_stock_move();

create or replace function log_price_change() returns trigger language plpgsql as $$
begin
  if new.price is distinct from old.price or new.cost is distinct from old.cost then
    insert into price_history(product_id, old_price, new_price, old_cost, new_cost)
    values (new.id, old.price, new.price, old.cost, new.cost);
  end if;
  return new;
end $$;
drop trigger if exists products_price_history on products;
create trigger products_price_history after update on products for each row execute function log_price_change();

-- ---------- Purchasing ----------
create table if not exists purchases (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references suppliers(id),
  created_at timestamptz not null default now(),
  status text not null default 'received' check (status in ('received','cancelled')),
  total numeric(12,2) not null default 0,
  note text,
  staff_id uuid references staff(id)
);

create table if not exists purchase_items (
  id bigint generated always as identity primary key,
  purchase_id uuid not null references purchases(id) on delete cascade,
  product_id uuid references products(id),
  cartons numeric(12,3) default 0,
  pieces numeric(12,3) default 0,                  -- loose pieces on top of the cartons
  carton_cost numeric(12,2) default 0,
  total_pieces numeric(14,3) not null,
  line_total numeric(12,2) not null
);

create table if not exists supplier_payments (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references suppliers(id),
  purchase_id uuid references purchases(id),
  amount numeric(12,2) not null,
  created_at timestamptz not null default now(),
  note text
);

create table if not exists supplier_returns (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references suppliers(id),
  created_at timestamptz not null default now(),
  credit numeric(12,2) not null default 0,         -- money taken off what you owe
  note text
);

create table if not exists supplier_return_items (
  id bigint generated always as identity primary key,
  return_id uuid not null references supplier_returns(id) on delete cascade,
  product_id uuid references products(id),
  qty numeric(12,3) not null,
  unit_cost numeric(12,4) not null default 0
);

-- ---------- Money and log ----------
create table if not exists cash_entries (          -- expenses (negative side) and other income
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('expense','income')),
  reason text not null,
  amount numeric(12,2) not null,
  staff_id uuid references staff(id),
  shift_id uuid references shifts(id)
);

create table if not exists activity_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  staff_id uuid references staff(id),
  device text,
  action text not null,
  details jsonb
);

-- ---------- Views ----------
create or replace view supplier_debt with (security_invoker = on) as
select s.id as supplier_id, s.name,
  coalesce((select sum(total) from purchases p where p.supplier_id = s.id and p.status <> 'cancelled'),0) as purchased,
  coalesce((select sum(amount) from supplier_payments sp where sp.supplier_id = s.id),0) as paid,
  coalesce((select sum(credit) from supplier_returns sr where sr.supplier_id = s.id),0) as returned,
  coalesce((select sum(total) from purchases p where p.supplier_id = s.id and p.status <> 'cancelled'),0)
  - coalesce((select sum(amount) from supplier_payments sp where sp.supplier_id = s.id),0)
  - coalesce((select sum(credit) from supplier_returns sr where sr.supplier_id = s.id),0) as owed
from suppliers s;

-- ---------- Functions the till calls ----------
-- One call saves a whole sale, return or exchange, moves stock (through recipes for café drinks)
-- and adds loyalty points. Sending the same sale twice does nothing the second time.
create or replace function record_sale(p jsonb) returns jsonb language plpgsql as $$
declare
  sid uuid := (p->>'id')::uuid;
  it jsonb;
  r record;
  reason_txt text;
  q numeric;
  bill bigint;
begin
  if exists (select 1 from sales where id = sid) then
    select bill_no into bill from sales where id = sid;
    return jsonb_build_object('status','duplicate','bill_no',bill);
  end if;

  insert into sales(id, created_at, kind, payment, staff_id, shift_id, device, customer_id,
                    subtotal, discount, total, paid, change_due, points_earned, points_used, note)
  values (sid, coalesce((p->>'created_at')::timestamptz, now()), coalesce(p->>'kind','sale'),
          coalesce(p->>'payment','cash'), nullif(p->>'staff_id','')::uuid, nullif(p->>'shift_id','')::uuid,
          p->>'device', nullif(p->>'customer_id','')::uuid,
          coalesce((p->>'subtotal')::numeric,0), coalesce((p->>'discount')::numeric,0),
          coalesce((p->>'total')::numeric,0), (p->>'paid')::numeric, (p->>'change_due')::numeric,
          coalesce((p->>'points_earned')::numeric,0), coalesce((p->>'points_used')::numeric,0), p->>'note')
  returning bill_no into bill;

  reason_txt := case coalesce(p->>'kind','sale') when 'sale' then 'sale' when 'return' then 'return' else 'exchange' end;

  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    q := (it->>'qty')::numeric;
    insert into sale_items(sale_id, product_id, name, qty, unit_price, unit_cost, discount, options, line_total)
    values (sid, nullif(it->>'product_id','')::uuid, it->>'name', q, coalesce((it->>'unit_price')::numeric,0),
            coalesce((it->>'unit_cost')::numeric,0), coalesce((it->>'discount')::numeric,0), it->'options',
            coalesce((it->>'line_total')::numeric,0));

    if nullif(it->>'product_id','') is not null then
      if exists (select 1 from recipes where product_id = (it->>'product_id')::uuid) then
        for r in select ingredient_id, qty from recipes where product_id = (it->>'product_id')::uuid loop
          insert into stock_moves(product_id, qty_change, reason, ref_id, staff_id, created_at)
          values (r.ingredient_id, -q * r.qty, reason_txt, sid, nullif(p->>'staff_id','')::uuid,
                  coalesce((p->>'created_at')::timestamptz, now()));
        end loop;
      elsif exists (select 1 from products where id = (it->>'product_id')::uuid and track_stock) then
        insert into stock_moves(product_id, qty_change, reason, ref_id, staff_id, unit_cost, created_at)
        values ((it->>'product_id')::uuid, -q, reason_txt, sid, nullif(p->>'staff_id','')::uuid,
                (it->>'unit_cost')::numeric, coalesce((p->>'created_at')::timestamptz, now()));
      end if;
    end if;
  end loop;

  if nullif(p->>'customer_id','') is not null then
    update customers set points = points + coalesce((p->>'points_earned')::numeric,0)
                                         - coalesce((p->>'points_used')::numeric,0)
    where id = (p->>'customer_id')::uuid;
  end if;

  return jsonb_build_object('status','ok','bill_no',bill);
end $$;

-- Saves a delivery from a supplier: adds stock in pieces, updates cost per piece, records any payment.
create or replace function record_purchase(p jsonb) returns jsonb language plpgsql as $$
declare
  pid uuid := coalesce(nullif(p->>'id','')::uuid, gen_random_uuid());
  it jsonb;
  pcs numeric;
  ppc numeric;
  tot numeric := 0;
begin
  if exists (select 1 from purchases where id = pid) then
    return jsonb_build_object('status','duplicate','id',pid);
  end if;
  insert into purchases(id, supplier_id, created_at, note, staff_id)
  values (pid, (p->>'supplier_id')::uuid, coalesce((p->>'created_at')::timestamptz, now()), p->>'note',
          nullif(p->>'staff_id','')::uuid);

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
    insert into supplier_payments(supplier_id, purchase_id, amount, note)
    values ((p->>'supplier_id')::uuid, pid, (p->>'paid')::numeric, 'Paid on delivery');
  end if;
  return jsonb_build_object('status','ok','id',pid,'total',tot);
end $$;

-- Cancels a delivery: takes its stock back out and removes its payment, so it no longer counts as debt.
create or replace function cancel_purchase(pid uuid) returns jsonb language plpgsql as $$
declare it record;
begin
  if (select status from purchases where id = pid) = 'cancelled' then
    return jsonb_build_object('status','already_cancelled');
  end if;
  for it in select product_id, total_pieces from purchase_items where purchase_id = pid loop
    insert into stock_moves(product_id, qty_change, reason, ref_id) values (it.product_id, -it.total_pieces, 'purchase_cancel', pid);
  end loop;
  delete from supplier_payments where purchase_id = pid;
  update purchases set status = 'cancelled' where id = pid;
  return jsonb_build_object('status','ok');
end $$;

-- Goods sent back to a supplier: stock goes down, what you owe goes down by the credit.
create or replace function record_supplier_return(p jsonb) returns jsonb language plpgsql as $$
declare rid uuid := gen_random_uuid(); it jsonb;
begin
  insert into supplier_returns(id, supplier_id, credit, note)
  values (rid, (p->>'supplier_id')::uuid, coalesce((p->>'credit')::numeric,0), p->>'note');
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    insert into supplier_return_items(return_id, product_id, qty, unit_cost)
    values (rid, (it->>'product_id')::uuid, (it->>'qty')::numeric, coalesce((it->>'unit_cost')::numeric,0));
    insert into stock_moves(product_id, qty_change, reason, ref_id, unit_cost)
    values ((it->>'product_id')::uuid, -(it->>'qty')::numeric, 'supplier_return', rid, (it->>'unit_cost')::numeric);
  end loop;
  return jsonb_build_object('status','ok','id',rid);
end $$;

-- Stock count: sets each counted item to the counted number and records the difference.
create or replace function record_count(p jsonb) returns jsonb language plpgsql as $$
declare it jsonb; cur numeric; n int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    select stock into cur from products where id = (it->>'product_id')::uuid;
    if cur is distinct from (it->>'counted')::numeric then
      insert into stock_moves(product_id, qty_change, reason, note, staff_id)
      values ((it->>'product_id')::uuid, (it->>'counted')::numeric - coalesce(cur,0), 'count', p->>'note',
              nullif(p->>'staff_id','')::uuid);
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('status','ok','changed',n);
end $$;

-- ---------- Security: only signed-in tills can read or write ----------
do $$
declare t text;
begin
  foreach t in array array['categories','suppliers','products','product_options','recipes','price_history','staff',
    'customers','settings','offers','shifts','sales','sale_items','stock_moves','purchases','purchase_items',
    'supplier_payments','supplier_returns','supplier_return_items','cash_entries','activity_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists tills_all on %I', t);
    execute format('create policy tills_all on %I for all to authenticated using (true) with check (true)', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;
revoke all on supplier_debt from anon;
revoke execute on function record_sale(jsonb), record_purchase(jsonb), cancel_purchase(uuid),
  record_supplier_return(jsonb), record_count(jsonb) from anon, public;
grant execute on function record_sale(jsonb), record_purchase(jsonb), cancel_purchase(uuid),
  record_supplier_return(jsonb), record_count(jsonb) to authenticated;

-- Product photos
insert into storage.buckets (id, name, public) values ('product-images','product-images', true)
on conflict (id) do nothing;
drop policy if exists tills_upload_images on storage.objects;
create policy tills_upload_images on storage.objects for all to authenticated
  using (bucket_id = 'product-images') with check (bucket_id = 'product-images');

-- Default settings
insert into settings(key, value) values
  ('store', '{"name_ar":"المحمصنجي","name_en":"Elmahmsangy","receipt_footer":"شكراً لزيارتكم"}'),
  ('loyalty', '{"egp_per_point":10,"point_value_egp":0.5,"min_points_to_use":20}'),
  ('restock', '{"cover_days":30,"lookback_days":30}')
on conflict (key) do nothing;
