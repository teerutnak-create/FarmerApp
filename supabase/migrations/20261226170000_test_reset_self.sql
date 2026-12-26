-- 🧪 เมนูทดสอบ (แอปต้นแบบ): ให้เกษตรกรรีเซตบัญชีตัวเองกลับเป็นเหมือนเพิ่งสมัคร
-- เรียกจากแอป: rpc('reset_my_test_account', { p_membership, p_supply, p_logs })
--   p_membership = ออกจากสมาชิก + ลบงานติดตาม + กลับเป็นกลุ่มค่าเริ่มต้น (บังคับล้างประวัติเบิกด้วย เพราะคนนอกต้องไม่เกี่ยวกับระบบเบิกเลย)
--   p_supply     = ลบคำขอ/สลิปเบิก ยอดค้าง วงเงิน และคืนของที่จอง/เบิกไปกลับเข้าคลัง
--   p_logs       = ลบบันทึกแปลงทั้งหมดของตัวเอง + รูปใบเสร็จของที่ซื้อจากข้างนอก
--   (ใบเสร็จออนไลน์ของการเบิกหายไปพร้อมประวัติเบิกเอง)
-- ทำได้กับบัญชีตัวเองเท่านั้น และเฉพาะบัญชีเกษตรกร (เจ้าหน้าที่รีเซตไม่ได้)
-- ⚠️ ก่อนเปิดใช้งานจริง ให้ลบฟังก์ชันนี้ทิ้ง: drop function public.reset_my_test_account(boolean, boolean, boolean);

create or replace function public.reset_my_test_account(
  p_membership boolean default true,
  p_supply boolean default true,
  p_logs boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_role text;
  v_line record;
  v_withdrawals int := 0;
  v_logs int := 0;
  v_member int := 0;
begin
  if v_id is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อน';
  end if;
  select role into v_role from public.profiles where id = v_id;
  if v_role is distinct from 'farmer' then
    raise exception 'เมนูทดสอบนี้ใช้ได้เฉพาะบัญชีเกษตรกร';
  end if;

  if p_membership then
    p_supply := true;
  end if;

  if p_supply then
    -- คืนของเข้าคลัง: ที่จองไว้ (รอรับของ) และที่ส่งมอบไปแล้ว
    for v_line in
      select w.status, i.catalog_id,
             coalesce(i.approved_qty, 0) as approved_qty,
             coalesce(i.handed_qty, 0) as handed_qty
      from public.supply_withdrawals as w
      join public.supply_withdrawal_items as i on i.withdrawal_id = w.id
      where w.farmer_id = v_id
    loop
      if v_line.status = 'approved' and v_line.approved_qty > 0 then
        update public.supply_catalog
        set reserved_qty = greatest(0, reserved_qty - v_line.approved_qty), updated_at = now()
        where id = v_line.catalog_id;
      elsif v_line.status in ('handed_over', 'completed') and v_line.handed_qty > 0 then
        update public.supply_catalog
        set stock_qty = stock_qty + v_line.handed_qty, updated_at = now()
        where id = v_line.catalog_id;
      end if;
    end loop;

    delete from public.supply_stock_moves
    where withdrawal_id in (select id from public.supply_withdrawals where farmer_id = v_id);
    delete from public.member_credit_ledger where farmer_id = v_id;
    delete from public.member_credit_limits where farmer_id = v_id;
    delete from public.supply_withdrawals where farmer_id = v_id;
    get diagnostics v_withdrawals = row_count;
  end if;

  if p_membership then
    delete from public.group_members where farmer_id = v_id;
    get diagnostics v_member = row_count;
    delete from public.farmer_followups where farmer_id = v_id;
    update public.profiles
    set group_id = 'pakmai', group_name = 'กลุ่มวิสาหกิจชุมชน ต.ผักไหม', updated_at = now()
    where id = v_id;
  end if;

  if p_logs then
    delete from public.farm_logs where farmer_id = v_id;
    get diagnostics v_logs = row_count;
    -- รูปใบเสร็จของที่ซื้อจากข้างนอก (ถ้ารัน 20261226190000_member_receipts.sql แล้ว)
    if to_regclass('public.member_receipts') is not null then
      execute 'delete from public.member_receipts where farmer_id = $1 and kind = ''external''' using v_id;
    end if;
  end if;

  return jsonb_build_object('withdrawals', v_withdrawals, 'logs', v_logs, 'membership', v_member);
end;
$$;

revoke all on function public.reset_my_test_account(boolean, boolean, boolean) from public, anon;
grant execute on function public.reset_my_test_account(boolean, boolean, boolean) to authenticated;
