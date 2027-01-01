-- รายการสินค้าในคลัง: อ่านได้เฉพาะสมาชิกที่ยังอยู่ในกลุ่ม และกรรมการวิสาหกิจของกลุ่ม
-- (เดิมทุกบัญชีที่ผูกกับกลุ่มอ่านได้ แม้ยังไม่ได้รับเข้าเป็นสมาชิก)
-- ต้องรัน 20261226150000_group_members.sql และ 20261229200000_enterprise_committee_role.sql มาก่อน
begin;

drop policy if exists supply_catalog_select_group on public.supply_catalog;
drop policy if exists supply_catalog_select_members on public.supply_catalog;
create policy supply_catalog_select_members on public.supply_catalog
  for select to authenticated
  using (
    (public.current_is_committee() and group_id = public.current_profile_group_id())
    or exists (
      select 1 from public.group_members as m
      where m.farmer_id = (select auth.uid())
        and m.group_id = supply_catalog.group_id
        and m.active
    )
  );

commit;
