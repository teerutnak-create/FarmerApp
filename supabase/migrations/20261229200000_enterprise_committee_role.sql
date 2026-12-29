-- บทบาทที่สาม: กรรมการวิสาหกิจชุมชน (ดูแลระบบเบิกสินค้าทั้งวงจรแทนเจ้าหน้าที่ ICS)
--
--   role = 'farmer'                                   เกษตรกร
--   role = 'officer'                                  เจ้าหน้าที่ ICS อย่างเดียว
--   role = 'officer'   + committee_status = 'active'  ควบ ICS และกรรมการวิสาหกิจ (สลับบทบาทในแอปได้)
--   role = 'committee' + committee_status = 'active'  กรรมการวิสาหกิจอย่างเดียว
--   role = 'committee' + committee_status อื่น          สมัครไว้ รอกรรมการคนเดิมอนุมัติ (ยังไม่มีสิทธิ์ใดๆ)
--
-- รันซ้ำได้ (idempotent) · ทั้งไฟล์อยู่ใน transaction เดียว ถ้าพังตรงไหนจะไม่มีอะไรเปลี่ยน
-- ต้องรันหลัง 20261226130000, 20261226150000 และ 20261226190000
-- ⚠️ ถ้ารันไฟล์เก่าเหล่านั้นหรือ 20261118195447 ซ้ำทีหลัง ต้องรันไฟล์นี้ตามอีกครั้ง
-- ⚠️ หลังรัน ยังไม่มีใครเป็นกรรมการ ต้องตั้งคนแรกเองด้วยคำสั่งท้ายไฟล์
begin;

do $$
begin
  if to_regclass('public.supply_catalog') is null then
    raise exception 'ต้องรัน 20261226130000_supply_withdrawal_workflow.sql ก่อน';
  end if;
  if to_regclass('public.group_members') is null then
    raise exception 'ต้องรัน 20261226150000_group_members.sql ก่อน';
  end if;
  if to_regclass('public.member_receipts') is null then
    raise exception 'ต้องรัน 20261226190000_member_receipts.sql ก่อน';
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 1) คอลัมน์และค่าที่อนุญาตใน profiles
-- ─────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists farmer_code text, -- มีอยู่แล้วในฐานข้อมูลจริง ใส่ไว้ให้ไฟล์ตรงกัน
  add column if not exists committee_status text not null default 'none',
  add column if not exists committee_updated_by uuid references public.profiles(id) on delete set null,
  add column if not exists committee_updated_at timestamptz;

-- เปลี่ยนเงื่อนไขของคอลัมน์ role (ไม่อิงชื่อ constraint เดิม)
do $$
declare
  v_name text;
begin
  for v_name in
    select c.conname
    from pg_constraint as c
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'c'
      and c.conkey = array[(
        select a.attnum from pg_attribute as a
        where a.attrelid = 'public.profiles'::regclass and a.attname = 'role'
      )]
  loop
    execute format('alter table public.profiles drop constraint %I', v_name);
  end loop;
end;
$$;
alter table public.profiles add constraint profiles_role_check
  check (role in ('farmer', 'officer', 'committee'));

alter table public.profiles drop constraint if exists profiles_committee_status_check;
alter table public.profiles add constraint profiles_committee_status_check
  check (committee_status in ('none', 'requested', 'active') and (role <> 'farmer' or committee_status = 'none'));

-- ─────────────────────────────────────────────────────────────
-- 2) สมัครสมาชิก (ต่อจากเวอร์ชันล่าสุดในฐานข้อมูล: เลือกเป็นเจ้าหน้าที่ ICS ได้เอง)
--    กรรมการวิสาหกิจถือคลังและเงินของกลุ่ม จึงต้องรอกรรมการคนเดิมอนุมัติก่อน
-- ─────────────────────────────────────────────────────────────
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_login_identifier text;
  v_date_of_birth date;
  v_farmer_code text;
  v_role text;
begin
  v_login_identifier := lower(btrim(coalesce(
    new.raw_user_meta_data ->> 'login_identifier',
    split_part(coalesce(new.email, ''), '@', 1)
  )));

  if v_login_identifier = '' then
    raise exception 'A login identifier is required to create a profile';
  end if;

  if nullif(new.raw_user_meta_data ->> 'date_of_birth', '') is not null then
    v_date_of_birth := (new.raw_user_meta_data ->> 'date_of_birth')::date;
  end if;

  -- เจ้าของระบบเลือกให้สมัครเป็นเจ้าหน้าที่ ICS ได้เองโดยไม่ต้องอนุมัติ
  v_role := case new.raw_user_meta_data ->> 'requested_role'
    when 'officer' then 'officer'
    when 'committee' then 'committee'
    else 'farmer'
  end;

  v_farmer_code := case when v_role = 'farmer'
    then nullif(btrim(coalesce(new.raw_user_meta_data ->> 'farmer_code', '')), '')
  end;

  insert into public.profiles (
    id, full_name, phone, farmer_code, login_identifier, date_of_birth, group_id, group_name, role, committee_status
  )
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'New user'),
    nullif(btrim(new.raw_user_meta_data ->> 'phone'), ''),
    v_farmer_code,
    v_login_identifier,
    v_date_of_birth,
    'pakmai',
    'กลุ่มวิสาหกิจชุมชน ต.ผักไหม',
    v_role,
    case when v_role = 'committee' then 'requested' else 'none' end
  );

  return new;
end;
$$;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3) ตัวเช็กสิทธิ์
-- ─────────────────────────────────────────────────────────────
create or replace function public.current_is_committee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles as p
    where p.id = (select auth.uid())
      and p.role in ('officer', 'committee')
      and p.committee_status = 'active'
  )
$$;
revoke all on function public.current_is_committee() from public, anon;
grant execute on function public.current_is_committee() to authenticated;

-- ฟังก์ชันของระบบเบิกทุกตัว (อนุมัติ ไม่อนุมัติ ส่งมอบ ยกเลิกสลิป เบิกหน้าร้าน คลัง ยอดค้าง วงเงิน)
-- เช็กสิทธิ์ผ่านฟังก์ชันนี้ที่เดียว จึงย้ายไปเป็นของกรรมการพร้อมกันทั้งหมด (คงชื่อเดิมไว้)
create or replace function public.supply_require_officer()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_caller();
begin
  if v_me.role not in ('officer', 'committee') or v_me.committee_status <> 'active' then
    raise exception 'เฉพาะกรรมการวิสาหกิจเท่านั้น';
  end if;
  return v_me;
end;
$$;

-- ทะเบียนสมาชิก: ICS (รับสมัคร 5 ขั้น) และกรรมการวิสาหกิจ จัดการได้ทั้งคู่
create or replace function public.group_require_staff()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_caller();
begin
  if v_me.role = 'officer' or (v_me.role = 'committee' and v_me.committee_status = 'active') then
    return v_me;
  end if;
  raise exception 'เฉพาะเจ้าหน้าที่ ICS หรือกรรมการวิสาหกิจเท่านั้น';
end;
$$;
revoke all on function public.supply_require_officer() from public, anon, authenticated;
revoke all on function public.group_require_staff() from public, anon, authenticated;

-- บันทึกเบิกตรงแบบเดิม: เฉพาะกรรมการ
create or replace function public.set_supply_withdrawal_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_id text;
begin
  if coalesce(current_setting('farmerapp.supply_rpc', true), '') = 'on' then
    return new;
  end if;

  v_group_id := public.current_profile_group_id();
  if auth.uid() is null or not public.current_is_committee() or v_group_id is null then
    raise exception 'เฉพาะกรรมการวิสาหกิจเท่านั้นที่บันทึกการเบิกได้';
  end if;

  if not exists (
    select 1 from public.profiles as farmer
    where farmer.id = new.farmer_id and farmer.role = 'farmer' and farmer.group_id = v_group_id
  ) then
    raise exception 'ไม่พบเกษตรกรคนนี้ในกลุ่มของคุณ';
  end if;

  new.group_id := v_group_id;
  new.created_by := auth.uid();
  new.created_at := now();
  new.withdrawn_at := coalesce(new.withdrawn_at, now());
  return new;
end;
$$;
revoke all on function public.set_supply_withdrawal_scope() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) ยกเลิกสลิป: แยกตัวทำงานออกมา เพื่อให้ ICS ที่นำสมาชิกออกจากกลุ่ม
--    ปิดสลิปค้างของคนนั้นได้โดยอัตโนมัติ แต่กดยกเลิกสลิปเองไม่ได้
-- ─────────────────────────────────────────────────────────────
create or replace function public.supply_void_internal(p_actor uuid, p_group_id text, p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_w public.supply_withdrawals;
  v_line public.supply_withdrawal_items;
  v_charged numeric;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'กรุณาใส่เหตุผลที่ยกเลิกสลิป';
  end if;

  select * into v_w from public.supply_withdrawals
  where id = p_id and group_id = p_group_id
  for update;
  if v_w.id is null then
    raise exception 'ไม่พบสลิปนี้ในกลุ่มของคุณ';
  end if;
  if v_w.status not in ('approved', 'handed_over', 'completed') then
    raise exception 'สลิปนี้ยกเลิกไม่ได้ในสถานะปัจจุบัน';
  end if;

  for v_line in select * from public.supply_withdrawal_items where withdrawal_id = p_id loop
    if v_w.status = 'approved' then
      if coalesce(v_line.approved_qty, 0) > 0 then
        update public.supply_catalog
        set reserved_qty = reserved_qty - v_line.approved_qty, updated_at = now()
        where id = v_line.catalog_id;
      end if;
    elsif coalesce(v_line.handed_qty, 0) > 0 then
      update public.supply_catalog
      set stock_qty = stock_qty + v_line.handed_qty, updated_at = now()
      where id = v_line.catalog_id;
      insert into public.supply_stock_moves (group_id, catalog_id, change_qty, kind, withdrawal_id, note, created_by)
      values (v_w.group_id, v_line.catalog_id, v_line.handed_qty, 'void_return', p_id, btrim(p_reason), p_actor);
    end if;
  end loop;

  select coalesce(sum(amount), 0) into v_charged
  from public.member_credit_ledger
  where withdrawal_id = p_id and kind in ('withdrawal', 'void_reversal');
  if v_charged < 0 then
    insert into public.member_credit_ledger (group_id, farmer_id, amount, kind, withdrawal_id, note, created_by)
    values (v_w.group_id, v_w.farmer_id, -v_charged, 'void_reversal', p_id, btrim(p_reason), p_actor);
  end if;

  update public.supply_withdrawals
  set status = 'void', void_reason = btrim(p_reason), voided_by = p_actor,
      voided_at = now(), updated_at = now()
  where id = p_id;
end;
$$;
revoke all on function public.supply_void_internal(uuid, text, uuid, text) from public, anon, authenticated;

create or replace function public.void_supply_withdrawal(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
begin
  perform public.supply_void_internal(v_me.id, v_me.group_id, p_id, p_reason);
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) ทะเบียนสมาชิก: ใช้ group_require_staff แทน (เนื้อหาเหมือนเดิม)
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_group_member(
  p_farmer_id uuid,
  p_member_code text default null,
  p_status text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.group_require_staff();
begin
  if not exists (
    select 1 from public.profiles
    where id = p_farmer_id and role = 'farmer' and group_id = v_me.group_id
  ) then
    raise exception 'ไม่พบเกษตรกรคนนี้ในกลุ่มของคุณ';
  end if;
  if p_status is not null and p_status not in ('C', 'T1', 'T2', 'T3', 'O') then
    raise exception 'สถานะสมาชิกไม่ถูกต้อง';
  end if;

  insert into public.group_members (farmer_id, group_id, member_code, status, active, added_by)
  values (p_farmer_id, v_me.group_id, nullif(btrim(coalesce(p_member_code, '')), ''), p_status, true, v_me.id)
  on conflict (farmer_id) do update
  set group_id = excluded.group_id,
      member_code = coalesce(excluded.member_code, public.group_members.member_code),
      status = coalesce(excluded.status, public.group_members.status),
      active = true,
      removed_at = null,
      removed_by = null,
      removed_reason = null,
      updated_at = now();
exception
  when unique_violation then
    raise exception 'รหัสสมาชิก % มีคนใช้แล้วในกลุ่มนี้', p_member_code;
end;
$$;

create or replace function public.set_group_member_status(p_farmer_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.group_require_staff();
begin
  if p_status not in ('C', 'T1', 'T2', 'T3', 'O') then
    raise exception 'สถานะสมาชิกไม่ถูกต้อง';
  end if;
  update public.group_members
  set status = p_status, updated_at = now()
  where farmer_id = p_farmer_id and group_id = v_me.group_id and active;
  if not found then
    raise exception 'ไม่พบสมาชิกรายนี้ในกลุ่ม';
  end if;
end;
$$;

create or replace function public.remove_group_member(p_farmer_id uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.group_require_staff();
  v_id uuid;
begin
  update public.group_members
  set active = false, removed_at = now(), removed_by = v_me.id,
      removed_reason = coalesce(btrim(p_reason), ''), updated_at = now()
  where farmer_id = p_farmer_id and group_id = v_me.group_id and active;
  if not found then
    raise exception 'ไม่พบสมาชิกรายนี้ในกลุ่ม';
  end if;

  update public.supply_withdrawals
  set status = 'rejected', rejected_reason = 'ไม่ได้เป็นสมาชิกวิสาหกิจแล้ว', rejected_by = v_me.id,
      rejected_at = now(), updated_at = now()
  where farmer_id = p_farmer_id and group_id = v_me.group_id and status = 'requested';

  for v_id in
    select id from public.supply_withdrawals
    where farmer_id = p_farmer_id and group_id = v_me.group_id and status = 'approved'
  loop
    perform public.supply_void_internal(v_me.id, v_me.group_id, v_id, 'ไม่ได้เป็นสมาชิกวิสาหกิจแล้ว');
  end loop;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 6) กรรมการมอบ/ถอนบทบาทให้เจ้าหน้าที่ในกลุ่ม
--    p_mode: 'ics' | 'committee' | 'both' | 'reject' (ไม่รับคำขอ → กลับเป็นเกษตรกร)
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_staff_role(p_profile_id uuid, p_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_p public.profiles;
begin
  if p_mode is null or p_mode not in ('ics', 'committee', 'both', 'reject') then
    raise exception 'บทบาทไม่ถูกต้อง';
  end if;
  if p_profile_id = v_me.id then
    raise exception 'เปลี่ยนบทบาทของตัวเองไม่ได้ ให้กรรมการคนอื่นเปลี่ยนให้';
  end if;

  select * into v_p from public.profiles
  where id = p_profile_id and group_id = v_me.group_id
  for update;
  if v_p.id is null or v_p.role not in ('officer', 'committee') then
    raise exception 'ไม่พบเจ้าหน้าที่คนนี้ในกลุ่มของคุณ';
  end if;
  if p_mode = 'reject' and not (v_p.role = 'committee' and v_p.committee_status <> 'active') then
    raise exception 'คนนี้ไม่มีคำขอเป็นกรรมการที่รออนุมัติ';
  end if;

  update public.profiles
  set role = case p_mode when 'committee' then 'committee' when 'reject' then 'farmer' else 'officer' end,
      committee_status = case when p_mode in ('committee', 'both') then 'active' else 'none' end,
      committee_updated_by = v_me.id,
      committee_updated_at = now(),
      updated_at = now()
  where id = v_p.id;
end;
$$;
revoke all on function public.set_staff_role(uuid, text) from public, anon;
grant execute on function public.set_staff_role(uuid, text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 7) สิทธิ์อ่าน (RLS)
-- ─────────────────────────────────────────────────────────────
-- กรรมการเห็นรายชื่อคนในกลุ่ม (เกษตรกร + เจ้าหน้าที่) · กฎเดิมของ ICS และเจ้าของบัญชียังอยู่ครบ
drop policy if exists profiles_select_committee_group on public.profiles;
create policy profiles_select_committee_group on public.profiles
  for select to authenticated
  using (public.current_is_committee() and group_id = public.current_profile_group_id());

drop policy if exists supply_withdrawals_select_self_or_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_select_self_or_officer_group on public.supply_withdrawals
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_is_committee() and group_id = public.current_profile_group_id())
  );

drop policy if exists supply_withdrawals_insert_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_insert_officer_group on public.supply_withdrawals
  for insert to authenticated
  with check (
    public.current_is_committee()
    and group_id = public.current_profile_group_id()
    and created_by = (select auth.uid())
  );

drop policy if exists supply_withdrawals_delete_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_delete_officer_group on public.supply_withdrawals
  for delete to authenticated
  using (
    public.current_is_committee()
    and group_id = public.current_profile_group_id()
    and source = 'officer_direct'
  );

drop policy if exists supply_stock_moves_select_officer on public.supply_stock_moves;
create policy supply_stock_moves_select_officer on public.supply_stock_moves
  for select to authenticated
  using (public.current_is_committee() and group_id = public.current_profile_group_id());

drop policy if exists member_credit_ledger_select on public.member_credit_ledger;
create policy member_credit_ledger_select on public.member_credit_ledger
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_is_committee() and group_id = public.current_profile_group_id())
  );

drop policy if exists member_credit_limits_select on public.member_credit_limits;
create policy member_credit_limits_select on public.member_credit_limits
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_is_committee() and group_id = public.current_profile_group_id())
  );

-- ใบเสร็จ: ICS ยังดูได้ทั้งหมด (หลักฐานตรวจแปลง ดูอย่างเดียว) · กรรมการเห็นเฉพาะใบเสร็จการเบิก
drop policy if exists member_receipts_select on public.member_receipts;
create policy member_receipts_select on public.member_receipts
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
    or (kind = 'withdrawal' and public.current_is_committee() and group_id = public.current_profile_group_id())
  );

commit;

-- ═════════════════════════════════════════════════════════════
-- ตั้งกรรมการคนแรก (รันแยกใน New query หลังไฟล์นี้ผ่านแล้ว · เปลี่ยนเบอร์โทรเป็นของคนนั้น)
-- คนต่อๆ ไปให้กรรมการมอบบทบาทกันเองในแอป ไม่ต้องแก้ในตารางอีก
--
-- ควบ ICS + กรรมการวิสาหกิจ:
--   update public.profiles set role = 'officer', committee_status = 'active' where login_identifier = '08XXXXXXXX';
--
-- กรรมการวิสาหกิจอย่างเดียว:
--   update public.profiles set role = 'committee', committee_status = 'active' where login_identifier = '08XXXXXXXX';
-- ═════════════════════════════════════════════════════════════
