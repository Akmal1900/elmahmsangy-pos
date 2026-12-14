-- Owner can delete a sale, return or exchange: its stock goes back as if it never happened,
-- loyalty points are undone, and the receipt and its lines are removed.
create or replace function delete_sale(sid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s record; m record; n int := 0;
begin
  if not is_owner() then raise exception 'Only the owner can delete sales'; end if;
  select * into s from sales where id = sid;
  if not found then return jsonb_build_object('status','not_found'); end if;
  for m in select product_id, qty_change from stock_moves where ref_id = sid and reason in ('sale','return','exchange') loop
    update products set stock = stock - m.qty_change, updated_at = now() where id = m.product_id;
    n := n + 1;
  end loop;
  delete from stock_moves where ref_id = sid and reason in ('sale','return','exchange');
  if s.customer_id is not null then
    update customers set points = points - coalesce(s.points_earned,0) + coalesce(s.points_used,0) where id = s.customer_id;
  end if;
  delete from sales where id = sid;
  return jsonb_build_object('status','ok','bill_no',s.bill_no,'total',s.total,'moves',n);
end $$;
revoke execute on function delete_sale(uuid) from anon, public;
grant execute on function delete_sale(uuid) to authenticated;
select 'delete_sale ready' as result;
