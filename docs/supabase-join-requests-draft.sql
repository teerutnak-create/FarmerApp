-- ร่าง (DRAFT) · ยังไม่ได้รันกับฐานข้อมูลจริง · ต้องให้เจ้าของ Supabase ตรวจและอนุมัติก่อน
-- เป้าหมาย: คำขอเข้าร่วมกลุ่มจากบัญชีใหม่ ซิงก์ข้ามเครื่องจริง (เกษตรกรส่งจากมือถือตัวเอง เจ้าหน้าที่เห็นจากเครื่องตัวเอง)
-- ตั้งใจวางไว้นอก supabase/migrations เพื่อไม่ให้ถูก db push โดยไม่ตั้งใจ
--
-- ผลกระทบที่ต้องตัดสินใจก่อนรัน:
-- 1) บัญชีใหม่จะ "ยังไม่มีกลุ่ม" (group_id = null) แทนการถูกใส่กลุ่มผักไหมอัตโนมัติเหมือนตอนนี้
--    บัญชีเดิมทั้งหมดไม่เปลี่ยน
-- 2) trigger set_farm_log_scope เดิมจะ raise error ถ้า group_id เป็น null
--    แปลว่าบัญชีที่ยังไม่มีกลุ่มจะบันทึก farm_logs ไม่ได้ จนกว่าจะได้รับเข้ากลุ่ม (ต้องเลือกว่าจะยอมหรือแก้ trigger)
-- 3) ใบสมัคร 5 ขั้น สถานะ AFL รูปเอกสาร ยังเก็บในเครื่อง ต้องมีตาราง/Storage แยกในรอบถัดไป

begin;

-- กลุ่มวิสาหกิจชุมชนที่ใช้แอป
create table if not exists public.enterprise_groups (
  id text primary key,
  name text not null,
  subdistrict text,
  district text,
  province text,
  accepts_any_area boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.enterprise_groups (id, name, subdistrict, district, province, accepts_any_area)
values ('pakmai', 'กลุ่มวิสาหกิจชุมชน ต.ผักไหม', 'ผักไหม', 'ห้วยทับทัน', 'ศรีสะเกษ', true)
on conflict (id) do nothing;

alter table public.enterprise_groups enable row level security;
drop policy if exists enterprise_groups_read_all on public.enterprise_groups;
create policy enterprise_groups_read_all on public.enterprise_groups
  for select to authenticated using (true);

-- บัญชีใหม่ยังไม่มีกลุ่ม (บัญชีเดิมไม่เปลี่ยน)
alter table public.profiles alter column group_id drop not null;
alter table public.profiles alter column group_id drop default;
alter table public.profiles alter column group_name drop not null;
alter table public.profiles alter column group_name drop default;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_login_identifier text;
  v_date_of_birth date;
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
  insert into public.profiles (id, full_name, phone, login_identifier, date_of_birth, group_id, group_name, role)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'New user'),
    nullif(btrim(new.raw_user_meta_data ->> 'phone'), ''),
    v_login_identifier,
    v_date_of_birth,
    null, -- ยังไม่มีกลุ่ม: ส่งคำขอเข้าร่วมกลุ่มเอง
    null,
    'farmer'
  );
  return new;
end;
$$;

-- คำขอเข้าร่วมกลุ่ม
create table if not exists public.group_join_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.profiles(id) on delete cascade,
  group_id text not null references public.enterprise_groups(id),
  name text not null,
  phone text not null,
  village text,
  subdistrict text not null,
  district text,
  province text not null,
  crops text[] not null default '{}',
  rai numeric,
  note text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  reason text,
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- คำขอที่ค้างอยู่ได้ทีละ 1 รายการต่อบัญชี
create unique index if not exists group_join_requests_one_pending_uidx
  on public.group_join_requests (account_id) where status = 'pending';

alter table public.group_join_requests enable row level security;

-- เกษตรกรเห็นคำขอของตัวเอง · เจ้าหน้าที่เห็นคำขอที่ส่งมากลุ่มของตัวเอง
drop policy if exists join_requests_select on public.group_join_requests;
create policy join_requests_select on public.group_join_requests
  for select to authenticated using (
    account_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
  );

-- ส่งคำขอได้เฉพาะบัญชีตัวเองที่ยังไม่มีกลุ่ม และต้องเป็นสถานะ pending
drop policy if exists join_requests_insert_self on public.group_join_requests;
create policy join_requests_insert_self on public.group_join_requests
  for insert to authenticated with check (
    account_id = (select auth.uid())
    and status = 'pending'
    and public.current_profile_role() = 'farmer'
    and public.current_profile_group_id() is null
  );

-- ไม่เปิด update ตรง ๆ: เปลี่ยนสถานะผ่านฟังก์ชันด้านล่างเท่านั้น

-- เกษตรกรยกเลิกคำขอของตัวเอง
create or replace function public.cancel_join_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.group_join_requests
     set status = 'cancelled', decided_at = now()
   where id = p_request_id and account_id = (select auth.uid()) and status = 'pending';
  if not found then raise exception 'Request not found or already handled'; end if;
end;
$$;

-- เจ้าหน้าที่ตอบคำขอ: accept = ใส่ผู้ขอเข้ากลุ่ม (ในแอปจะเปิดใบสมัคร 5 ขั้นต่อ) · decline = ไม่รับพร้อมเหตุผล
-- หมายเหตุ: ถ้าต้องการให้ "เป็นสมาชิก" หลังผ่านขั้น 5 เท่านั้น ให้ accept แค่เปลี่ยนสถานะคำขอ
--           แล้วค่อยตั้ง group_id ตอนอนุมัติสมาชิก (ต้องมีตารางใบสมัครก่อน)
create or replace function public.decide_join_request(p_request_id uuid, p_accept boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.group_join_requests;
begin
  if public.current_profile_role() <> 'officer' then
    raise exception 'Only officers can decide join requests';
  end if;
  select * into v_req from public.group_join_requests
   where id = p_request_id and status = 'pending' for update;
  if not found then raise exception 'Request not found or already handled'; end if;
  if v_req.group_id <> public.current_profile_group_id() then
    raise exception 'Officers can only decide requests for their own group';
  end if;
  update public.group_join_requests
     set status = case when p_accept then 'accepted' else 'declined' end,
         reason = p_reason, decided_by = (select auth.uid()), decided_at = now()
   where id = p_request_id;
end;
$$;

revoke all on function public.cancel_join_request(uuid) from public;
revoke all on function public.decide_join_request(uuid, boolean, text) from public;
grant execute on function public.cancel_join_request(uuid) to authenticated;
grant execute on function public.decide_join_request(uuid, boolean, text) to authenticated;

commit;
