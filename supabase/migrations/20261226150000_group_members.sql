-- ทะเบียนสมาชิกวิสาหกิจ (แหล่งข้อมูลเดียวว่าใครเป็นสมาชิก) + จำกัดระบบเบิกสินค้าให้เฉพาะสมาชิก
-- ต่อจาก 20261226130000_supply_withdrawal_workflow.sql · รันซ้ำได้ · อยู่ใน transaction เดียว
begin;

create table if not exists public.group_members (
  farmer_id uuid primary key references public.profiles(id) on delete cascade,
  group_id text not null,
  member_code text,
  status text check (status in ('C', 'T1', 'T2', 'T3', 'O')),
  active boolean not null default true,
  joined_at timestamptz not null default now(),
  added_by uuid references public.profiles(id),
  removed_at timestamptz,
  removed_by uuid references public.profiles(id),
  removed_reason text,
  updated_at timestamptz not null default now()
);

create unique index if not exists group_members_group_code_uidx
  on public.group_members (group_id, member_code) where member_code is not null;
create index if not exists group_members_group_active_idx
  on public.group_members (group_id, active);

-- ใช้ในกฎและฟังก์ชันอื่น: เป็นสมาชิกที่ยังอยู่ในกลุ่มนี้หรือไม่
create or replace function public.is_active_group_member(p_farmer_id uuid, p_group_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members as m
    where m.farmer_id = p_farmer_id and m.group_id = p_group_id and m.active
  );
$$;

-- เจ้าหน้าที่เพิ่มสมาชิก (หรือรับกลับเข้ากลุ่ม) · ไม่ส่งรหัส/สถานะ = คงค่าเดิม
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
  v_me public.profiles := public.supply_require_officer();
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
  v_me public.profiles := public.supply_require_officer();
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

-- นำออกจากกลุ่ม (เก็บประวัติไว้ ไม่ลบแถว)
create or replace function public.remove_group_member(p_farmer_id uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_id uuid;
begin
  update public.group_members
  set active = false, removed_at = now(), removed_by = v_me.id,
      removed_reason = coalesce(btrim(p_reason), ''), updated_at = now()
  where farmer_id = p_farmer_id and group_id = v_me.group_id and active;
  if not found then
    raise exception 'ไม่พบสมาชิกรายนี้ในกลุ่ม';
  end if;

  -- ตัดออกจากระบบเบิกทันที: คำขอที่รอตรวจ → ไม่อนุมัติ · สลิปที่ยังไม่มารับ → ยกเลิก (คืนของที่จองไว้)
  update public.supply_withdrawals
  set status = 'rejected', rejected_reason = 'ไม่ได้เป็นสมาชิกวิสาหกิจแล้ว', rejected_by = v_me.id,
      rejected_at = now(), updated_at = now()
  where farmer_id = p_farmer_id and group_id = v_me.group_id and status = 'requested';

  for v_id in
    select id from public.supply_withdrawals
    where farmer_id = p_farmer_id and group_id = v_me.group_id and status = 'approved'
  loop
    perform public.void_supply_withdrawal(v_id, 'ไม่ได้เป็นสมาชิกวิสาหกิจแล้ว');
  end loop;
end;
$$;

-- ระบบเบิกสินค้า: สร้างรายการและอนุมัติได้เฉพาะสมาชิกที่ยังอยู่ในกลุ่ม
create or replace function public.enforce_supply_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
    or (tg_op = 'UPDATE' and new.status = 'approved' and old.status is distinct from 'approved') then
    if not public.is_active_group_member(new.farmer_id, new.group_id) then
      raise exception 'เฉพาะสมาชิกวิสาหกิจเท่านั้นที่เบิกสินค้าได้';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_supply_member_before_write on public.supply_withdrawals;
create trigger enforce_supply_member_before_write
  before insert or update on public.supply_withdrawals
  for each row execute function public.enforce_supply_member();

-- สิทธิ์: อ่านได้เฉพาะคนในกลุ่มเดียวกัน · เขียนผ่านฟังก์ชันเท่านั้น
alter table public.group_members enable row level security;
revoke all on table public.group_members from anon, authenticated;
grant select on table public.group_members to authenticated;

drop policy if exists group_members_select_group on public.group_members;
create policy group_members_select_group on public.group_members
  for select to authenticated
  using (farmer_id = (select auth.uid()) or group_id = public.current_profile_group_id());

revoke all on function public.is_active_group_member(uuid, text) from public, anon, authenticated;
revoke all on function public.enforce_supply_member() from public, anon, authenticated;
revoke all on function public.set_group_member(uuid, text, text) from public, anon;
revoke all on function public.set_group_member_status(uuid, text) from public, anon;
revoke all on function public.remove_group_member(uuid, text) from public, anon;
grant execute on function public.set_group_member(uuid, text, text) to authenticated;
grant execute on function public.set_group_member_status(uuid, text) to authenticated;
grant execute on function public.remove_group_member(uuid, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_members') then
    alter publication supabase_realtime add table public.group_members;
  end if;
end;
$$;

commit;
