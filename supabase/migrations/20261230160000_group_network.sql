-- เครือข่ายกลุ่มบนฐานข้อมูล: คำขอเข้าร่วมกลุ่ม · ใบสมัคร 5 ขั้น · กองกลาง (น้ำหนักที่ส่ง การขาย ส่วนแบ่ง)
-- (เดิมเก็บในเครื่องของแต่ละคน เกษตรกรกับเจ้าหน้าที่ที่ใช้คนละเครื่องจึงไม่เห็นข้อมูลของกัน)
--
-- ต้องรัน 20261229200000_enterprise_committee_role.sql มาก่อน · รันซ้ำได้ · อยู่ใน transaction เดียว
-- ตารางทั้งหมดอ่านได้ตามสิทธิ์ แต่เขียนได้ผ่านฟังก์ชันในไฟล์นี้เท่านั้น
begin;

do $$
begin
  if to_regprocedure('public.current_is_committee()') is null then
    raise exception 'ต้องรัน 20261229200000_enterprise_committee_role.sql ก่อน';
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 1) ตาราง
-- ─────────────────────────────────────────────────────────────
create table if not exists public.group_join_requests (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  farmer_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  phone text not null,
  dob text not null default '',
  village text not null default '',
  subdistrict text not null,
  district text not null default '',
  province text not null,
  crops jsonb not null default '[]'::jsonb,
  rai text not null default '',
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  reason text,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_by_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists group_join_requests_one_pending_uidx
  on public.group_join_requests (farmer_id) where status = 'pending';
create index if not exists group_join_requests_group_idx
  on public.group_join_requests (group_id, status, created_at desc);

create table if not exists public.membership_applications (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  join_request_id uuid references public.group_join_requests(id) on delete set null,
  member_code text not null,
  applicant jsonb not null,
  warnings jsonb not null default '[]'::jsonb,
  filled_by uuid references public.profiles(id) on delete set null,
  filled_by_name text not null default '',
  current_step text not null default '1'
    check (current_step in ('1', '2', '3', '4', '5', 'member', 'rejected', 'cancelled')),
  steps jsonb not null default '{}'::jsonb,
  rejected_at timestamptz,
  rejected_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, member_code)
);
create unique index if not exists membership_applications_one_open_uidx
  on public.membership_applications (applicant_id) where current_step in ('1', '2', '3', '4', '5');
create index if not exists membership_applications_group_idx
  on public.membership_applications (group_id, created_at desc);

-- รูปเอกสาร (บัตรประชาชน โฉนด สัญญา ฯลฯ) แยกตาราง เพื่อจำกัดคนที่เปิดดูได้
create table if not exists public.membership_files (
  application_id uuid not null references public.membership_applications(id) on delete cascade,
  file_key text not null check (file_key in ('idCard', 'land', 'signedForm', 'visit', 'meeting', 'chair', 'fee', 'contract')),
  image_data text not null check (length(image_data) <= 8000000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (application_id, file_key)
);

-- น้ำหนักจริงที่สมาชิกส่งเข้ากองกลาง (ฐานของการแบ่งเงิน)
create table if not exists public.pool_deliveries (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  farmer_id uuid references public.profiles(id) on delete set null,
  farmer_name text not null,
  crop text not null check (length(btrim(crop)) > 0),
  season_year text not null check (season_year ~ '^[0-9]{4}$'),
  kg numeric(12,2) not null check (kg > 0),
  moisture numeric(5,2) check (moisture >= 0 and moisture <= 100),
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_by_name text not null default '',
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id) on delete set null
);
create index if not exists pool_deliveries_group_idx
  on public.pool_deliveries (group_id, season_year, crop) where voided_at is null;

create table if not exists public.pool_sales (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  pool_key text not null,
  crop text not null,
  season_year text not null,
  price_per_ton numeric(12,2) not null check (price_per_ton > 0),
  total_kg numeric(14,2) not null check (total_kg > 0),
  sold_kg numeric(14,2) not null check (sold_kg > 0),
  total_baht numeric(14,2) not null check (total_baht > 0),
  receipt_image text not null check (length(receipt_image) between 1 and 8000000),
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_by_name text not null default '',
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles(id) on delete set null
);
create index if not exists pool_sales_group_idx on public.pool_sales (group_id, created_at desc);

create table if not exists public.pool_sale_payouts (
  sale_id uuid not null references public.pool_sales(id) on delete cascade,
  line_no integer not null,
  group_id text not null,
  farmer_id uuid references public.profiles(id) on delete set null,
  farmer_name text not null,
  kg numeric(14,2) not null,
  share numeric not null,
  sold_kg numeric(14,2) not null,
  baht numeric(14,2) not null check (baht >= 0),
  primary key (sale_id, line_no)
);
create index if not exists pool_sale_payouts_farmer_idx on public.pool_sale_payouts (farmer_id);

-- ประวัติการเปลี่ยนสถานะ C/T1/T2/T3/O (หลักฐานให้ CB) บันทึกเองทุกครั้งที่สถานะเปลี่ยน
alter table public.group_members add column if not exists status_history jsonb not null default '[]'::jsonb;

create or replace function public.log_member_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is not null and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    new.status_history := jsonb_build_array(jsonb_build_object(
      'status', new.status,
      'at', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
      'by', coalesce((select p.full_name from public.profiles as p where p.id = auth.uid()), ''),
      'note', case when new.status = 'O' then 'CB อนุมัติแล้ว' else '' end
    )) || coalesce(new.status_history, '[]'::jsonb);
  end if;
  return new;
end;
$$;
drop trigger if exists log_member_status_before_write on public.group_members;
create trigger log_member_status_before_write
  before insert or update on public.group_members
  for each row execute function public.log_member_status();

-- ─────────────────────────────────────────────────────────────
-- 2) ตัวช่วย
-- ─────────────────────────────────────────────────────────────
create or replace function public.network_require_officer()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_caller();
begin
  if v_me.role is distinct from 'officer' then
    raise exception 'เฉพาะเจ้าหน้าที่ของกลุ่มเท่านั้น';
  end if;
  return v_me;
end;
$$;

create or replace function public.network_stamp(p_name text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'done', true,
    'at', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
    'by', p_name
  )
$$;

-- ─────────────────────────────────────────────────────────────
-- 3) คำขอเข้าร่วมกลุ่ม
-- ─────────────────────────────────────────────────────────────
create or replace function public.send_join_request(p_group_id text, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_caller();
  v_id uuid;
begin
  if v_me.role is distinct from 'farmer' then
    raise exception 'ส่งคำขอเข้าร่วมกลุ่มได้เฉพาะบัญชีเกษตรกร';
  end if;
  if exists (select 1 from public.group_members where farmer_id = v_me.id and active) then
    raise exception 'คุณเป็นสมาชิกกลุ่มอยู่แล้ว';
  end if;
  if exists (select 1 from public.membership_applications
             where applicant_id = v_me.id and current_step in ('1', '2', '3', '4', '5')) then
    raise exception 'คุณมีใบสมัครที่กำลังดำเนินการอยู่แล้ว';
  end if;
  if coalesce(btrim(p_group_id), '') = '' then
    raise exception 'กรุณาเลือกกลุ่มที่ต้องการเข้าร่วม';
  end if;
  if coalesce(btrim(p_data ->> 'subdistrict'), '') = '' or coalesce(btrim(p_data ->> 'province'), '') = '' then
    raise exception 'กรุณากรอกตำบลและจังหวัดของแปลง';
  end if;
  if coalesce(btrim(p_data ->> 'phone'), '') = '' then
    raise exception 'กรุณากรอกเบอร์โทรให้เจ้าหน้าที่ติดต่อกลับ';
  end if;

  insert into public.group_join_requests
    (group_id, farmer_id, name, phone, dob, village, subdistrict, district, province, crops, rai, note)
  values (
    btrim(p_group_id), v_me.id, v_me.full_name, btrim(p_data ->> 'phone'),
    case when v_me.date_of_birth is null then ''
      else to_char(v_me.date_of_birth, 'DD/MM/') || (extract(year from v_me.date_of_birth)::int + 543)::text end,
    btrim(coalesce(p_data ->> 'village', '')), btrim(p_data ->> 'subdistrict'),
    btrim(coalesce(p_data ->> 'district', '')), btrim(p_data ->> 'province'),
    case when jsonb_typeof(p_data -> 'crops') = 'array' then p_data -> 'crops' else '[]'::jsonb end,
    btrim(coalesce(p_data ->> 'rai', '')), left(btrim(coalesce(p_data ->> 'note', '')), 1000)
  )
  returning id into v_id;
  return v_id;
exception
  when unique_violation then
    raise exception 'คุณส่งคำขอไว้แล้ว รอเจ้าหน้าที่ติดต่อกลับ';
end;
$$;

create or replace function public.cancel_join_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.group_join_requests
  set status = 'cancelled', decided_at = now()
  where id = p_id and farmer_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'ยกเลิกไม่ได้ เจ้าหน้าที่ดำเนินการกับคำขอนี้แล้ว';
  end if;
end;
$$;

create or replace function public.decline_join_request(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
begin
  update public.group_join_requests
  set status = 'declined', reason = coalesce(nullif(btrim(p_reason), ''), 'ยังไม่รับคำขอในตอนนี้'),
      decided_by = v_me.id, decided_by_name = v_me.full_name, decided_at = now()
  where id = p_id and group_id = v_me.group_id and status = 'pending';
  if not found then
    raise exception 'คำขอนี้ถูกดำเนินการไปแล้ว';
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 4) ใบสมัคร 5 ขั้น
-- ─────────────────────────────────────────────────────────────
-- รับใบสมัคร: ผูกกับบัญชีของผู้สมัครเสมอ (จากคำขอ หรือบัญชีที่เจ้าหน้าที่เลือก/สร้างให้) และออกรหัสให้
create or replace function public.submit_membership_application(
  p_applicant_id uuid,
  p_request_id uuid,
  p_applicant jsonb,
  p_warnings jsonb,
  p_files jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
  v_applicant_id uuid := p_applicant_id;
  v_year text := (extract(year from now() at time zone 'Asia/Bangkok')::int + 543)::text;
  v_seq int;
  v_code text;
  v_app_id uuid;
begin
  if p_request_id is not null then
    select farmer_id into v_applicant_id from public.group_join_requests
    where id = p_request_id and group_id = v_me.group_id and status = 'pending'
    for update;
    if v_applicant_id is null then
      raise exception 'คำขอนี้ถูกดำเนินการไปแล้ว';
    end if;
  elsif not exists (select 1 from public.profiles
                    where id = v_applicant_id and role = 'farmer' and group_id = v_me.group_id) then
    raise exception 'ไม่พบบัญชีเกษตรกรของผู้สมัคร';
  end if;
  if exists (select 1 from public.group_members where farmer_id = v_applicant_id and active) then
    raise exception 'เกษตรกรรายนี้เป็นสมาชิกอยู่แล้ว';
  end if;
  if coalesce(btrim(p_applicant ->> 'name'), '') = '' or coalesce(btrim(p_applicant ->> 'subdistrict'), '') = ''
    or coalesce(btrim(p_applicant ->> 'province'), '') = '' then
    raise exception 'ข้อมูลผู้สมัครไม่ครบ';
  end if;

  -- เลขรหัสต่อจากเลขมากสุดที่เคยออก (ทีละคน กันรหัสซ้ำ)
  perform pg_advisory_xact_lock(hashtext('member_code:' || v_me.group_id));
  select greatest(35, coalesce(max(substring(c.code from '([0-9]{1,8})$')::int), 0)) + 1 into v_seq
  from (
    select member_code as code from public.group_members where group_id = v_me.group_id
    union all
    select member_code from public.membership_applications where group_id = v_me.group_id
  ) as c
  where c.code ~ '^PKM-[0-9]{4}-[0-9]{1,8}$';
  v_code := 'PKM-' || v_year || '-' || lpad(v_seq::text, greatest(4, length(v_seq::text)), '0');

  begin
    insert into public.membership_applications
      (group_id, applicant_id, join_request_id, member_code, applicant, warnings, filled_by, filled_by_name)
    values (
      v_me.group_id, v_applicant_id, p_request_id, v_code, p_applicant - 'docs',
      case when jsonb_typeof(p_warnings) = 'array' then p_warnings else '[]'::jsonb end,
      v_me.id, v_me.full_name
    )
    returning id into v_app_id;
  exception
    when unique_violation then
      raise exception 'มีใบสมัครของผู้สมัครรายนี้ที่ยังดำเนินการอยู่แล้ว';
  end;

  insert into public.membership_files (application_id, file_key, image_data, created_by)
  select v_app_id, f.key, f.value, v_me.id
  from jsonb_each_text(coalesce(p_files, '{}'::jsonb)) as f
  where f.key in ('idCard', 'land', 'signedForm') and coalesce(f.value, '') <> '';

  -- เปิดใบสมัครแล้ว คำขอที่ค้างอยู่ของคนนี้ถือว่ารับเรื่องแล้ว
  update public.group_join_requests
  set status = 'accepted', decided_by = v_me.id, decided_by_name = v_me.full_name, decided_at = now()
  where farmer_id = v_applicant_id and group_id = v_me.group_id and status = 'pending';

  return v_code;
end;
$$;

-- เดินขั้นใบสมัคร · p_action: docs · visit · visit_fail · meeting · chair · fee · contract · training · reject · cancel
create or replace function public.advance_membership_application(
  p_id uuid,
  p_action text,
  p_data jsonb default '{}'::jsonb,
  p_photo text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
  v_app public.membership_applications;
  v_stamp jsonb := public.network_stamp(v_me.full_name);
  v_need text;
  v_step text;
  v_steps jsonb;
  v_approval jsonb;
  v_reason text;
  v_file text;
begin
  select * into v_app from public.membership_applications
  where id = p_id and group_id = v_me.group_id
  for update;
  if v_app.id is null then
    raise exception 'ไม่พบใบสมัคร';
  end if;
  if v_app.current_step not in ('1', '2', '3', '4', '5') then
    raise exception 'ใบสมัครนี้ปิดแล้ว';
  end if;

  v_need := case p_action
    when 'docs' then '1' when 'visit' then '2' when 'visit_fail' then '2'
    when 'meeting' then '3' when 'chair' then '3' when 'fee' then '3'
    when 'contract' then '4' when 'training' then '5'
    when 'reject' then v_app.current_step when 'cancel' then v_app.current_step end;
  if v_need is null then
    raise exception 'ขั้นตอนไม่ถูกต้อง';
  end if;
  if v_need <> v_app.current_step then
    raise exception 'ใบสมัครนี้ถูกดำเนินการไปแล้ว กรุณาเปิดหน้านี้ใหม่';
  end if;

  v_step := v_app.current_step;
  v_steps := v_app.steps;
  v_approval := coalesce(v_steps -> 'approval', '{}'::jsonb);

  if p_action = 'docs' then
    if (select count(*) from public.membership_files
        where application_id = p_id and file_key in ('idCard', 'land')) < 2 then
      raise exception 'ยังขาดรูปสำเนาบัตรประชาชน หรือสำเนาโฉนด/สัญญาเช่าที่ดิน';
    end if;
    v_step := '2';
    v_steps := v_steps || jsonb_build_object('apply', v_stamp);

  elsif p_action in ('visit', 'visit_fail') then
    if coalesce(jsonb_typeof(p_data -> 'gps'), 'null') <> 'object' and coalesce(p_photo, '') = '' then
      raise exception 'ต้องบันทึกพิกัด GPS หรือแนบรูปหลักฐานการลงพื้นที่อย่างน้อย 1 อย่าง';
    end if;
    v_stamp := v_stamp || jsonb_build_object(
      'risk', coalesce(p_data -> 'risk', '{}'::jsonb), 'gps', p_data -> 'gps',
      'note', coalesce(p_data ->> 'note', ''), 'passed', p_action = 'visit');
    v_steps := v_steps || jsonb_build_object('visit', v_stamp);
    v_file := 'visit';
    if p_action = 'visit' then
      v_step := '3';
    else
      v_step := 'rejected';
      v_reason := coalesce(nullif(btrim(p_data ->> 'note'), ''), 'ผลประเมินความเสี่ยงแปลงไม่ผ่าน');
    end if;

  elsif p_action in ('meeting', 'chair', 'fee') then
    if p_action <> 'meeting' and not (v_approval ? 'meeting') then
      raise exception 'ต้องบันทึกมติที่ประชุมกรรมการก่อน';
    end if;
    if v_approval ? p_action then
      raise exception 'ใบสมัครนี้ถูกดำเนินการไปแล้ว กรุณาเปิดหน้านี้ใหม่';
    end if;
    v_approval := v_approval || jsonb_build_object(p_action, v_stamp);
    v_steps := v_steps || jsonb_build_object('approval', v_approval);
    v_file := p_action;
    if v_approval ?& array['meeting', 'chair', 'fee'] then
      v_step := '4';
    end if;

  elsif p_action = 'contract' then
    v_step := '5';
    v_steps := v_steps || jsonb_build_object('contract', v_stamp);
    v_file := 'contract';

  elsif p_action = 'training' then
    v_step := 'member';
    v_steps := v_steps || jsonb_build_object('training', v_stamp || jsonb_build_object(
      'topic', coalesce(nullif(btrim(p_data ->> 'topic'), ''), 'ระบบ ICS · กฎการทำอินทรีย์ · มาตรฐานที่ขอรับรอง')));
    -- ผู้สมัครอาจเลือกกลุ่มอื่นไว้ตอนสมัครบัญชี ให้ย้ายมากลุ่มที่รับเป็นสมาชิก
    update public.profiles
    set group_id = v_me.group_id, group_name = v_me.group_name, updated_at = now()
    where id = v_app.applicant_id and group_id is distinct from v_me.group_id;
    perform public.set_group_member(v_app.applicant_id, v_app.member_code, null);

  elsif p_action = 'reject' then
    v_step := 'rejected';
    v_reason := coalesce(nullif(btrim(p_data ->> 'reason'), ''), 'ไม่ผ่านการพิจารณา');

  else -- cancel
    if v_app.current_step not in ('1', '2') then
      raise exception 'ใบสมัครเข้าสู่การพิจารณาของกรรมการแล้ว ยกเลิกไม่ได้ ให้บันทึกเป็นไม่ผ่านการพิจารณาแทน';
    end if;
    v_step := 'cancelled';
    delete from public.membership_files where application_id = p_id; -- ไม่เก็บรูปบัตรของคนที่ยกเลิกแล้ว
  end if;

  if v_file is not null and coalesce(p_photo, '') <> '' then
    insert into public.membership_files (application_id, file_key, image_data, created_by)
    values (p_id, v_file, p_photo, v_me.id)
    on conflict (application_id, file_key) do update
    set image_data = excluded.image_data, created_by = excluded.created_by, created_at = now();
  end if;

  update public.membership_applications
  set current_step = v_step, steps = v_steps, updated_at = now(),
      rejected_at = case when v_step = 'rejected' then now() else rejected_at end,
      rejected_reason = coalesce(v_reason, rejected_reason)
  where id = p_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) กองกลาง: น้ำหนักที่ส่ง · การขาย · ส่วนแบ่ง
-- ─────────────────────────────────────────────────────────────
create or replace function public.record_pool_delivery(
  p_farmer_id uuid, p_crop text, p_season_year text, p_kg numeric, p_moisture numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
  v_name text;
begin
  select p.full_name into v_name
  from public.group_members as m
  join public.profiles as p on p.id = m.farmer_id
  where m.farmer_id = p_farmer_id and m.group_id = v_me.group_id and m.active;
  if v_name is null then
    raise exception 'ไม่พบสมาชิกรายนี้ในกลุ่ม';
  end if;
  if p_kg is null or p_kg <= 0 then
    raise exception 'น้ำหนักต้องมากกว่า 0';
  end if;
  insert into public.pool_deliveries
    (group_id, farmer_id, farmer_name, crop, season_year, kg, moisture, recorded_by, recorded_by_name)
  values (v_me.group_id, p_farmer_id, v_name, p_crop, p_season_year, p_kg, p_moisture, v_me.id, v_me.full_name);
end;
$$;

create or replace function public.void_pool_delivery(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
begin
  update public.pool_deliveries set voided_at = now(), voided_by = v_me.id
  where id = p_id and group_id = v_me.group_id and voided_at is null;
  if not found then
    raise exception 'ไม่พบรายการนี้ หรือถูกลบไปแล้ว';
  end if;
end;
$$;

-- ฐานข้อมูลคิดส่วนแบ่งเองจากน้ำหนักที่ส่งจริง ไม่รับตัวเลขเงินจากหน้าจอ
-- ปัดลงเป็นสตางค์ เศษที่เหลือให้คนที่ส่งมากที่สุด ยอดรวมจึงตรงพอดี
create or replace function public.record_pool_sale(
  p_pool_key text, p_crop text, p_season_year text,
  p_price_per_ton numeric, p_sold_kg numeric, p_expected_kg numeric, p_receipt text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
  v_total_kg numeric;
  v_baht numeric;
  v_id uuid;
begin
  if p_price_per_ton is null or p_price_per_ton <= 0 or p_sold_kg is null or p_sold_kg <= 0 then
    raise exception 'ราคาและน้ำหนักต้องมากกว่า 0';
  end if;
  if coalesce(p_receipt, '') = '' then
    raise exception 'กรุณาแนบรูปใบเสร็จหรือหลักฐานการขายก่อนบันทึก';
  end if;

  lock table public.pool_deliveries in share mode; -- น้ำหนักต้องไม่เปลี่ยนระหว่างคิดเงิน
  select sum(d.kg) into v_total_kg
  from public.pool_deliveries as d
  join public.group_members as m on m.farmer_id = d.farmer_id and m.group_id = d.group_id and m.active
  where d.group_id = v_me.group_id and d.crop = p_crop and d.season_year = p_season_year and d.voided_at is null;
  if coalesce(v_total_kg, 0) <= 0 then
    raise exception 'ยังไม่มีสมาชิกส่ง%เข้ากอง', p_crop;
  end if;
  if p_expected_kg is distinct from v_total_kg then
    raise exception 'น้ำหนักในกองเปลี่ยนไปแล้ว กรุณากดคำนวณใหม่ก่อนบันทึก';
  end if;

  v_baht := round(p_price_per_ton * p_sold_kg / 1000, 2);
  insert into public.pool_sales
    (group_id, pool_key, crop, season_year, price_per_ton, total_kg, sold_kg, total_baht, receipt_image, recorded_by, recorded_by_name)
  values (v_me.group_id, p_pool_key, p_crop, p_season_year, p_price_per_ton, v_total_kg, p_sold_kg, v_baht, p_receipt, v_me.id, v_me.full_name)
  returning id into v_id;

  insert into public.pool_sale_payouts (sale_id, line_no, group_id, farmer_id, farmer_name, kg, share, sold_kg, baht)
  select v_id, r.line_no, v_me.group_id, r.farmer_id, r.name, r.kg, r.kg / v_total_kg,
         round(p_sold_kg * r.kg / v_total_kg, 2),
         r.base + case when r.line_no = 1 then v_baht - sum(r.base) over () else 0 end
  from (
    select t.farmer_id, t.name, t.kg,
           row_number() over (order by t.kg desc, t.farmer_id)::int as line_no,
           trunc(v_baht * t.kg / v_total_kg, 2) as base
    from (
      select d.farmer_id, max(p.full_name) as name, sum(d.kg) as kg
      from public.pool_deliveries as d
      join public.group_members as m on m.farmer_id = d.farmer_id and m.group_id = d.group_id and m.active
      join public.profiles as p on p.id = d.farmer_id
      where d.group_id = v_me.group_id and d.crop = p_crop and d.season_year = p_season_year and d.voided_at is null
      group by d.farmer_id
    ) as t
  ) as r;
  return v_id;
end;
$$;

-- ลบจากหน้าจอ แต่ยังเก็บไว้ในฐานข้อมูลว่าใครลบเมื่อไร
create or replace function public.delete_pool_sale(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.network_require_officer();
begin
  update public.pool_sales set deleted_at = now(), deleted_by = v_me.id
  where id = p_id and group_id = v_me.group_id and deleted_at is null;
  if not found then
    raise exception 'ไม่พบรายการขายนี้ หรือถูกลบไปแล้ว';
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 6) รายชื่อสมาชิกพร้อมข้อมูลการเกษตรที่เปิดเผยในกลุ่มได้ (ไม่มีเบอร์โทร วันเกิด หรือเอกสาร)
--    คนที่ยังไม่เป็นสมาชิกได้รายการว่าง
-- ─────────────────────────────────────────────────────────────
create or replace function public.get_group_network()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_caller();
  v_group text := v_me.group_id;
begin
  if v_me.role = 'farmer' then
    select m.group_id into v_group from public.group_members as m where m.farmer_id = v_me.id and m.active;
  elsif v_me.role <> 'officer' and not public.current_is_committee() then
    v_group := null;
  end if;
  if v_group is null then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.farmer_id,
      'name', p.full_name,
      'member_code', m.member_code,
      'status', m.status,
      'status_history', m.status_history,
      'joined_at', to_char(m.joined_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD'),
      'village', a.applicant ->> 'village',
      'subdistrict', a.applicant ->> 'subdistrict',
      'district', a.applicant ->> 'district',
      'province', a.applicant ->> 'province',
      'rai', a.applicant -> 'rai',
      'crops', a.applicant -> 'crops',
      'deliveries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', d.id, 'crop', d.crop, 'season_year', d.season_year, 'kg', d.kg, 'moisture', d.moisture,
          'at', to_char(d.created_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD')
        ) order by d.created_at desc)
        from public.pool_deliveries as d
        where d.farmer_id = m.farmer_id and d.group_id = m.group_id and d.voided_at is null
      ), '[]'::jsonb)
    ) order by m.member_code nulls last, p.full_name)
    from public.group_members as m
    join public.profiles as p on p.id = m.farmer_id
    left join lateral (
      select x.applicant from public.membership_applications as x
      where x.applicant_id = m.farmer_id and x.group_id = m.group_id and x.current_step = 'member'
      order by x.updated_at desc limit 1
    ) as a on true
    where m.group_id = v_group and m.active
  ), '[]'::jsonb);
end;
$$;

-- 🧪 ใช้คู่กับปุ่มทดสอบ "ออกจากกลุ่ม" (ลบทิ้งพร้อม reset_my_test_account ก่อนเปิดใช้งานจริง)
create or replace function public.reset_my_test_applications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_profile_role() is distinct from 'farmer' then
    raise exception 'เมนูทดสอบนี้ใช้ได้เฉพาะบัญชีเกษตรกร';
  end if;
  delete from public.membership_applications where applicant_id = auth.uid();
  delete from public.group_join_requests where farmer_id = auth.uid();
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 7) สิทธิ์
-- ─────────────────────────────────────────────────────────────
alter table public.group_join_requests enable row level security;
alter table public.membership_applications enable row level security;
alter table public.membership_files enable row level security;
alter table public.pool_deliveries enable row level security;
alter table public.pool_sales enable row level security;
alter table public.pool_sale_payouts enable row level security;

revoke all on table public.group_join_requests, public.membership_applications, public.membership_files,
  public.pool_deliveries, public.pool_sales, public.pool_sale_payouts from anon, authenticated;
grant select on table public.group_join_requests, public.membership_applications, public.membership_files,
  public.pool_deliveries, public.pool_sales, public.pool_sale_payouts to authenticated;

drop policy if exists group_join_requests_select on public.group_join_requests;
create policy group_join_requests_select on public.group_join_requests
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
  );

drop policy if exists membership_applications_select on public.membership_applications;
create policy membership_applications_select on public.membership_applications
  for select to authenticated
  using (
    applicant_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
  );

-- รูปบัตรประชาชน/โฉนด: ใครก็สมัครเป็นเจ้าหน้าที่ ICS ได้เอง จึงไม่เปิดให้เจ้าหน้าที่ทุกคน
-- เห็นเฉพาะเจ้าหน้าที่ที่รับใบสมัครนั้น และเจ้าหน้าที่ที่เป็นกรรมการวิสาหกิจด้วย
drop policy if exists membership_files_select on public.membership_files;
create policy membership_files_select on public.membership_files
  for select to authenticated
  using (exists (
    select 1 from public.membership_applications as a
    where a.id = application_id
      and public.current_profile_role() = 'officer'
      and a.group_id = public.current_profile_group_id()
      and (a.filled_by = (select auth.uid()) or public.current_is_committee())
  ));

drop policy if exists pool_deliveries_select on public.pool_deliveries;
create policy pool_deliveries_select on public.pool_deliveries
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
    or (public.current_is_committee() and group_id = public.current_profile_group_id())
  );

-- เกษตรกรเห็นเฉพาะการขายที่ตัวเองมีส่วนแบ่ง และเห็นเฉพาะแถวเงินของตัวเอง
drop policy if exists pool_sale_payouts_select on public.pool_sale_payouts;
create policy pool_sale_payouts_select on public.pool_sale_payouts
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
    or (public.current_is_committee() and group_id = public.current_profile_group_id())
  );

drop policy if exists pool_sales_select on public.pool_sales;
create policy pool_sales_select on public.pool_sales
  for select to authenticated
  using (
    (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
    or (public.current_is_committee() and group_id = public.current_profile_group_id())
    or exists (
      select 1 from public.pool_sale_payouts as x
      where x.sale_id = id and x.farmer_id = (select auth.uid())
    )
  );

revoke all on function public.log_member_status() from public, anon, authenticated;
revoke all on function public.network_require_officer() from public, anon, authenticated;
revoke all on function public.network_stamp(text) from public, anon, authenticated;

revoke all on function public.send_join_request(text, jsonb) from public, anon;
revoke all on function public.cancel_join_request(uuid) from public, anon;
revoke all on function public.decline_join_request(uuid, text) from public, anon;
revoke all on function public.submit_membership_application(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.advance_membership_application(uuid, text, jsonb, text) from public, anon;
revoke all on function public.record_pool_delivery(uuid, text, text, numeric, numeric) from public, anon;
revoke all on function public.void_pool_delivery(uuid) from public, anon;
revoke all on function public.record_pool_sale(text, text, text, numeric, numeric, numeric, text) from public, anon;
revoke all on function public.delete_pool_sale(uuid) from public, anon;
revoke all on function public.get_group_network() from public, anon;
revoke all on function public.reset_my_test_applications() from public, anon;

grant execute on function public.send_join_request(text, jsonb) to authenticated;
grant execute on function public.cancel_join_request(uuid) to authenticated;
grant execute on function public.decline_join_request(uuid, text) to authenticated;
grant execute on function public.submit_membership_application(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.advance_membership_application(uuid, text, jsonb, text) to authenticated;
grant execute on function public.record_pool_delivery(uuid, text, text, numeric, numeric) to authenticated;
grant execute on function public.void_pool_delivery(uuid) to authenticated;
grant execute on function public.record_pool_sale(text, text, text, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.delete_pool_sale(uuid) to authenticated;
grant execute on function public.get_group_network() to authenticated;
grant execute on function public.reset_my_test_applications() to authenticated;

-- แจ้งเตือนสดเมื่อมีคำขอใหม่หรือใบสมัครเดินขั้น
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['group_join_requests', 'membership_applications'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;

commit;

-- ให้ Supabase รู้จักฟังก์ชันใหม่ทันที
notify pgrst, 'reload schema';
