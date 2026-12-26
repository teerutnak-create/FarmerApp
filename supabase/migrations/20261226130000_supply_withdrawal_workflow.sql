-- ระบบเบิกสินค้าแบบไฮบริด: คำขอจากเกษตรกร → เจ้าหน้าที่ตรวจ + ยืนยันด้วยรหัสผ่าน → ออกสลิป
-- → ส่งมอบ (ตัดสต็อก + บันทึกยอดค้างเครดิต) → เกษตรกรยืนยันรับ / เจ้าหน้าที่ปิดแทน
-- ต่อยอดจาก 20261226040000_supply_withdrawals.sql (ของเดิมยังใช้ได้: การบันทึกตรงของเจ้าหน้าที่จะได้สถานะ completed)
-- รันได้ซ้ำ (idempotent) · ทั้งไฟล์อยู่ใน transaction เดียว ถ้าพังตรงไหนจะไม่มีอะไรเปลี่ยน
begin;

create extension if not exists pgcrypto with schema extensions;

-- ─────────────────────────────────────────────────────────────
-- 1) คลังสินค้าของกลุ่ม
-- ─────────────────────────────────────────────────────────────
create table if not exists public.supply_catalog (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  name text not null check (length(btrim(name)) > 0),
  category text not null default 'อื่นๆ'
    check (category in ('เมล็ดพันธุ์', 'ปุ๋ย', 'สารชีวภัณฑ์', 'อุปกรณ์', 'อื่นๆ')),
  unit text not null check (length(btrim(unit)) > 0),
  unit_price numeric(12,2) not null default 0 check (unit_price >= 0),
  stock_qty numeric(12,2) not null default 0 check (stock_qty >= 0),
  reserved_qty numeric(12,2) not null default 0 check (reserved_qty >= 0),
  is_sample boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supply_catalog_reserved_le_stock check (reserved_qty <= stock_qty),
  constraint supply_catalog_group_name_key unique (group_id, name)
);

create table if not exists public.supply_stock_moves (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  catalog_id uuid not null references public.supply_catalog(id),
  change_qty numeric(12,2) not null check (change_qty <> 0),
  kind text not null check (kind in ('receive', 'withdraw', 'void_return', 'adjust')),
  withdrawal_id uuid references public.supply_withdrawals(id) on delete set null,
  note text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists supply_stock_moves_catalog_idx
  on public.supply_stock_moves (catalog_id, created_at desc);

-- ─────────────────────────────────────────────────────────────
-- 2) ขยายตารางเบิกสินค้าเดิม
-- ─────────────────────────────────────────────────────────────
alter table public.supply_withdrawals
  add column if not exists status text not null default 'completed',
  add column if not exists source text not null default 'officer_direct',
  add column if not exists request_no text,
  add column if not exists slip_no text,
  add column if not exists pickup_date date,
  add column if not exists requested_at timestamptz,
  add column if not exists officer_note text not null default '',
  add column if not exists approved_by uuid references public.profiles(id),
  add column if not exists approved_by_name text,
  add column if not exists approved_at timestamptz,
  add column if not exists rejected_reason text,
  add column if not exists rejected_by uuid references public.profiles(id),
  add column if not exists rejected_at timestamptz,
  add column if not exists handed_over_by uuid references public.profiles(id),
  add column if not exists handed_over_at timestamptz,
  add column if not exists received_at timestamptz,
  add column if not exists closed_by_officer boolean not null default false,
  add column if not exists signed_paper_url text,
  add column if not exists void_reason text,
  add column if not exists voided_by uuid references public.profiles(id),
  add column if not exists voided_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.supply_withdrawals drop constraint if exists supply_withdrawals_status_check;
alter table public.supply_withdrawals add constraint supply_withdrawals_status_check
  check (status in ('requested', 'rejected', 'cancelled', 'approved', 'handed_over', 'completed', 'void'));

alter table public.supply_withdrawals drop constraint if exists supply_withdrawals_source_check;
alter table public.supply_withdrawals add constraint supply_withdrawals_source_check
  check (source in ('farmer_request', 'officer_walkin', 'officer_direct'));

create unique index if not exists supply_withdrawals_group_request_no_uidx
  on public.supply_withdrawals (group_id, request_no) where request_no is not null;
create unique index if not exists supply_withdrawals_group_slip_no_uidx
  on public.supply_withdrawals (group_id, slip_no) where slip_no is not null;
create index if not exists supply_withdrawals_group_status_idx
  on public.supply_withdrawals (group_id, status, created_at desc);

create table if not exists public.supply_withdrawal_items (
  id uuid primary key default gen_random_uuid(),
  withdrawal_id uuid not null references public.supply_withdrawals(id) on delete cascade,
  catalog_id uuid not null references public.supply_catalog(id),
  item_name text not null,
  unit text not null,
  requested_qty numeric(12,2) not null check (requested_qty > 0),
  approved_qty numeric(12,2) check (approved_qty >= 0),
  handed_qty numeric(12,2) check (handed_qty >= 0),
  unit_price numeric(12,2) check (unit_price >= 0),
  created_at timestamptz not null default now(),
  constraint supply_withdrawal_items_unique_catalog unique (withdrawal_id, catalog_id)
);

create index if not exists supply_withdrawal_items_withdrawal_idx
  on public.supply_withdrawal_items (withdrawal_id);

-- ─────────────────────────────────────────────────────────────
-- 3) บัญชีเครดิตสมาชิก (ติดลบ = ยอดค้าง)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.member_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  farmer_id uuid not null references public.profiles(id) on delete cascade,
  amount numeric(12,2) not null check (amount <> 0),
  kind text not null check (kind in ('withdrawal', 'sale_deduction', 'cash_repayment', 'void_reversal', 'adjustment')),
  withdrawal_id uuid references public.supply_withdrawals(id) on delete set null,
  note text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists member_credit_ledger_farmer_idx
  on public.member_credit_ledger (farmer_id, created_at desc);

-- วงเงินเครดิต: เก็บไว้ก่อน ยังไม่บังคับใช้
create table if not exists public.member_credit_limits (
  farmer_id uuid primary key references public.profiles(id) on delete cascade,
  group_id text not null,
  credit_limit numeric(12,2) check (credit_limit >= 0),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

create or replace view public.member_credit_balances
with (security_invoker = true) as
  select group_id, farmer_id, sum(amount)::numeric(12,2) as balance, max(created_at) as last_entry_at
  from public.member_credit_ledger
  group by group_id, farmer_id;

-- ─────────────────────────────────────────────────────────────
-- 4) เลขรันต่อเนื่อง REQ-2569-0001 / WD-2569-0001 (ออกโดยฐานข้อมูล)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.supply_counters (
  group_id text not null,
  prefix text not null,
  year_be integer not null,
  last_no integer not null default 0,
  primary key (group_id, prefix, year_be)
);

create or replace function public.next_supply_no(p_group_id text, p_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year integer := extract(year from (now() at time zone 'Asia/Bangkok'))::integer + 543;
  v_no integer;
begin
  insert into public.supply_counters as c (group_id, prefix, year_be, last_no)
  values (p_group_id, p_prefix, v_year, 1)
  on conflict (group_id, prefix, year_be) do update set last_no = c.last_no + 1
  returning c.last_no into v_no;
  return p_prefix || '-' || v_year || '-' || lpad(v_no::text, 4, '0');
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 5) ให้ trigger เดิมของ kuy ยอมให้ฟังก์ชันด้านล่างสร้างคำขอแทนเกษตรกรได้
--    (การ insert ตรงจากแอปยังบังคับว่าต้องเป็นเจ้าหน้าที่ในกลุ่มเหมือนเดิม)
-- ─────────────────────────────────────────────────────────────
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
  if auth.uid() is null
    or public.current_profile_role() is distinct from 'officer'
    or v_group_id is null then
    raise exception 'An authenticated officer profile is required to manage supply withdrawals';
  end if;

  if not exists (
    select 1
    from public.profiles as farmer
    where farmer.id = new.farmer_id
      and farmer.role = 'farmer'
      and farmer.group_id = v_group_id
  ) then
    raise exception 'Officers can only record withdrawals for farmers in their group';
  end if;

  new.group_id := v_group_id;
  new.created_by := auth.uid();
  new.created_at := now();
  new.withdrawn_at := coalesce(new.withdrawn_at, now());
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 6) ฟังก์ชันช่วย
-- ─────────────────────────────────────────────────────────────
create or replace function public.supply_caller()
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me public.profiles;
begin
  select * into v_me from public.profiles where id = auth.uid();
  if v_me.id is null then
    raise exception 'กรุณาเข้าสู่ระบบก่อน';
  end if;
  if v_me.group_id is null then
    raise exception 'บัญชีนี้ยังไม่อยู่ในกลุ่มวิสาหกิจ';
  end if;
  return v_me;
end;
$$;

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
  if v_me.role is distinct from 'officer' then
    raise exception 'เฉพาะเจ้าหน้าที่เท่านั้น';
  end if;
  return v_me;
end;
$$;

create or replace function public.supply_create_request(
  p_farmer_id uuid,
  p_group_id text,
  p_created_by uuid,
  p_source text,
  p_items jsonb,
  p_pickup_date date,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_item jsonb;
  v_cat public.supply_catalog;
  v_qty numeric;
  v_dupes integer;
  v_summary text := '';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'กรุณาเลือกสินค้าอย่างน้อย 1 รายการ';
  end if;

  select count(*) - count(distinct e ->> 'catalog_id') into v_dupes
  from jsonb_array_elements(p_items) as e;
  if v_dupes > 0 then
    raise exception 'มีสินค้าซ้ำกันในคำขอ';
  end if;

  perform set_config('farmerapp.supply_rpc', 'on', true);

  insert into public.supply_withdrawals (
    farmer_id, group_id, item_summary, note, created_by,
    status, source, request_no, requested_at, pickup_date
  )
  values (
    p_farmer_id, p_group_id, 'กำลังสร้างรายการ', coalesce(btrim(p_note), ''), p_created_by,
    'requested', p_source, public.next_supply_no(p_group_id, 'REQ'), now(), p_pickup_date
  )
  returning id into v_id;

  perform set_config('farmerapp.supply_rpc', '', true);

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'qty')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'จำนวนที่ขอเบิกต้องมากกว่า 0';
    end if;

    select * into v_cat
    from public.supply_catalog
    where id = (v_item ->> 'catalog_id')::uuid
      and group_id = p_group_id
      and active;
    if v_cat.id is null then
      raise exception 'ไม่พบสินค้านี้ในคลังของกลุ่ม';
    end if;
    if v_qty > v_cat.stock_qty - v_cat.reserved_qty then
      raise exception '% เหลือให้เบิกได้ % %', v_cat.name, trim_scale(v_cat.stock_qty - v_cat.reserved_qty), v_cat.unit;
    end if;

    insert into public.supply_withdrawal_items (withdrawal_id, catalog_id, item_name, unit, requested_qty, unit_price)
    values (v_id, v_cat.id, v_cat.name, v_cat.unit, v_qty, v_cat.unit_price);

    v_summary := v_summary
      || case when v_summary = '' then '' else ', ' end
      || v_cat.name || ' ' || trim_scale(v_qty)::text || ' ' || v_cat.unit;
  end loop;

  update public.supply_withdrawals set item_summary = v_summary where id = v_id;
  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 7) ฟังก์ชันที่แอปเรียก (ทุกการเปลี่ยนสถานะต้องผ่านตรงนี้)
-- ─────────────────────────────────────────────────────────────

-- เกษตรกรส่งคำขอ · p_items = [{"catalog_id": "...", "qty": 2}]
create or replace function public.submit_supply_request(
  p_items jsonb,
  p_pickup_date date default null,
  p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_caller();
begin
  if v_me.role is distinct from 'farmer' then
    raise exception 'เฉพาะเกษตรกรที่ส่งคำขอเบิกได้';
  end if;
  return public.supply_create_request(v_me.id, v_me.group_id, v_me.id, 'farmer_request', p_items, p_pickup_date, p_note);
end;
$$;

-- เจ้าหน้าที่สร้างรายการให้คนที่มาโดยไม่ได้ส่งคำขอ (แล้วไปขั้นอนุมัติต่อ)
create or replace function public.create_supply_walkin(
  p_farmer_id uuid,
  p_items jsonb,
  p_note text default ''
)
returns uuid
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
  return public.supply_create_request(p_farmer_id, v_me.group_id, v_me.id, 'officer_walkin', p_items, null, p_note);
end;
$$;

-- เกษตรกรยกเลิกคำขอของตัวเอง (เฉพาะตอนรอตรวจ)
create or replace function public.cancel_supply_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.supply_withdrawals
  set status = 'cancelled', updated_at = now()
  where id = p_id and farmer_id = auth.uid() and status = 'requested';
  if not found then
    raise exception 'ยกเลิกไม่ได้ คำขอนี้ถูกตรวจไปแล้วหรือไม่ใช่ของคุณ';
  end if;
end;
$$;

-- เจ้าหน้าที่อนุมัติ + ยืนยันด้วยรหัสผ่านบัญชีตัวเอง → จองของในคลัง + ออกเลขสลิป
-- p_items = [{"item_id": "...", "approved_qty": 2, "unit_price": 350}] (ไม่ส่ง = ใช้จำนวนที่ขอและราคาในคลัง)
create or replace function public.approve_supply_withdrawal(
  p_id uuid,
  p_password text,
  p_items jsonb default '[]'::jsonb,
  p_officer_note text default ''
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_w public.supply_withdrawals;
  v_line public.supply_withdrawal_items;
  v_cat public.supply_catalog;
  v_qty numeric;
  v_price numeric;
  v_total numeric := 0;
  v_any boolean := false;
  v_slip text;
begin
  if not exists (
    select 1 from auth.users as u
    where u.id = v_me.id
      and u.encrypted_password is not null
      and u.encrypted_password = extensions.crypt(coalesce(p_password, ''), u.encrypted_password)
  ) then
    raise exception 'รหัสผ่านไม่ถูกต้อง';
  end if;

  select * into v_w from public.supply_withdrawals
  where id = p_id and group_id = v_me.group_id
  for update;
  if v_w.id is null then
    raise exception 'ไม่พบคำขอเบิกนี้ในกลุ่มของคุณ';
  end if;
  if v_w.status <> 'requested' then
    raise exception 'คำขอนี้ไม่ได้อยู่ในสถานะรอตรวจ';
  end if;

  for v_line in
    select * from public.supply_withdrawal_items where withdrawal_id = p_id order by created_at, id
  loop
    v_qty := null;
    v_price := null;
    select (e ->> 'approved_qty')::numeric, (e ->> 'unit_price')::numeric
    into v_qty, v_price
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as e
    where e ->> 'item_id' = v_line.id::text
    limit 1;

    v_qty := coalesce(v_qty, v_line.requested_qty);
    v_price := coalesce(v_price, v_line.unit_price, 0);
    if v_qty < 0 or v_price < 0 then
      raise exception 'จำนวนและราคาต้องไม่ติดลบ';
    end if;

    if v_qty > 0 then
      select * into v_cat from public.supply_catalog where id = v_line.catalog_id for update;
      if v_qty > v_cat.stock_qty - v_cat.reserved_qty then
        raise exception '% เหลือให้เบิกได้ % %', v_cat.name, trim_scale(v_cat.stock_qty - v_cat.reserved_qty), v_cat.unit;
      end if;
      update public.supply_catalog
      set reserved_qty = reserved_qty + v_qty, updated_at = now()
      where id = v_cat.id;
      v_any := true;
    end if;

    update public.supply_withdrawal_items
    set approved_qty = v_qty, unit_price = v_price
    where id = v_line.id;
    v_total := v_total + v_qty * v_price;
  end loop;

  if not v_any then
    raise exception 'ต้องอนุมัติอย่างน้อย 1 รายการ ถ้าไม่ให้เบิกเลยให้กด "ไม่อนุมัติ"';
  end if;

  v_slip := public.next_supply_no(v_me.group_id, 'WD');

  update public.supply_withdrawals
  set status = 'approved',
      slip_no = v_slip,
      total_amount = v_total,
      approved_by = v_me.id,
      approved_by_name = v_me.full_name,
      approved_at = now(),
      officer_note = coalesce(btrim(p_officer_note), ''),
      updated_at = now()
  where id = p_id;

  return v_slip;
end;
$$;

-- เจ้าหน้าที่ไม่อนุมัติ (ต้องมีเหตุผล)
create or replace function public.reject_supply_request(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'กรุณาใส่เหตุผลที่ไม่อนุมัติ';
  end if;
  update public.supply_withdrawals
  set status = 'rejected', rejected_reason = btrim(p_reason), rejected_by = v_me.id,
      rejected_at = now(), updated_at = now()
  where id = p_id and group_id = v_me.group_id and status = 'requested';
  if not found then
    raise exception 'ไม่พบคำขอที่รอตรวจนี้ในกลุ่มของคุณ';
  end if;
end;
$$;

-- เจ้าหน้าที่ส่งมอบของ → ตัดสต็อก + บันทึกยอดค้าง
-- p_items = [{"item_id": "...", "handed_qty": 1}] (ไม่ส่ง = ให้ครบตามที่อนุมัติ)
-- p_close_for_farmer = true เมื่อเกษตรกรไม่มีมือถือ → ปิดงานแทน (แนบรูปใบเซ็นรับใน p_signed_paper_url)
create or replace function public.hand_over_supply_withdrawal(
  p_id uuid,
  p_items jsonb default '[]'::jsonb,
  p_close_for_farmer boolean default false,
  p_signed_paper_url text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_w public.supply_withdrawals;
  v_line public.supply_withdrawal_items;
  v_qty numeric;
  v_total numeric := 0;
begin
  select * into v_w from public.supply_withdrawals
  where id = p_id and group_id = v_me.group_id
  for update;
  if v_w.id is null then
    raise exception 'ไม่พบสลิปนี้ในกลุ่มของคุณ';
  end if;
  if v_w.status <> 'approved' then
    raise exception 'สลิปนี้ไม่ได้อยู่ในสถานะรอรับของ';
  end if;

  for v_line in
    select * from public.supply_withdrawal_items where withdrawal_id = p_id order by created_at, id
  loop
    v_qty := null;
    select (e ->> 'handed_qty')::numeric into v_qty
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as e
    where e ->> 'item_id' = v_line.id::text
    limit 1;
    v_qty := coalesce(v_qty, v_line.approved_qty, 0);

    if v_qty < 0 or v_qty > coalesce(v_line.approved_qty, 0) then
      raise exception 'จำนวนที่ส่งมอบของ % ต้องไม่เกินจำนวนที่อนุมัติ', v_line.item_name;
    end if;

    if coalesce(v_line.approved_qty, 0) > 0 then
      update public.supply_catalog
      set reserved_qty = reserved_qty - v_line.approved_qty,
          stock_qty = stock_qty - v_qty,
          updated_at = now()
      where id = v_line.catalog_id;
    end if;

    if v_qty > 0 then
      insert into public.supply_stock_moves (group_id, catalog_id, change_qty, kind, withdrawal_id, note, created_by)
      values (v_w.group_id, v_line.catalog_id, -v_qty, 'withdraw', p_id, coalesce(v_w.slip_no, ''), v_me.id);
    end if;

    update public.supply_withdrawal_items set handed_qty = v_qty where id = v_line.id;
    v_total := v_total + v_qty * coalesce(v_line.unit_price, 0);
  end loop;

  update public.supply_withdrawals
  set status = case when p_close_for_farmer then 'completed' else 'handed_over' end,
      total_amount = v_total,
      handed_over_by = v_me.id,
      handed_over_at = now(),
      withdrawn_at = now(),
      closed_by_officer = coalesce(p_close_for_farmer, false),
      received_at = case when p_close_for_farmer then now() else null end,
      signed_paper_url = nullif(btrim(coalesce(p_signed_paper_url, '')), ''),
      updated_at = now()
  where id = p_id;

  if v_total > 0 then
    insert into public.member_credit_ledger (group_id, farmer_id, amount, kind, withdrawal_id, note, created_by)
    values (v_w.group_id, v_w.farmer_id, -v_total, 'withdrawal', p_id, coalesce(v_w.slip_no, ''), v_me.id);
  end if;
end;
$$;

-- เกษตรกรกดยืนยันรับของ
create or replace function public.confirm_supply_receipt(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.supply_withdrawals
  set status = 'completed', received_at = now(), updated_at = now()
  where id = p_id and farmer_id = auth.uid() and status = 'handed_over';
  if not found then
    raise exception 'ยืนยันไม่ได้ สลิปนี้ยังไม่ได้ส่งมอบหรือไม่ใช่ของคุณ';
  end if;
end;
$$;

-- เจ้าหน้าที่ยกเลิกสลิป (ไม่ลบ) → คืนของเข้าคลัง + กลับรายการยอดค้าง
create or replace function public.void_supply_withdrawal(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_w public.supply_withdrawals;
  v_line public.supply_withdrawal_items;
  v_charged numeric;
begin
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'กรุณาใส่เหตุผลที่ยกเลิกสลิป';
  end if;

  select * into v_w from public.supply_withdrawals
  where id = p_id and group_id = v_me.group_id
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
      values (v_w.group_id, v_line.catalog_id, v_line.handed_qty, 'void_return', p_id, btrim(p_reason), v_me.id);
    end if;
  end loop;

  select coalesce(sum(amount), 0) into v_charged
  from public.member_credit_ledger
  where withdrawal_id = p_id and kind in ('withdrawal', 'void_reversal');
  if v_charged < 0 then
    insert into public.member_credit_ledger (group_id, farmer_id, amount, kind, withdrawal_id, note, created_by)
    values (v_w.group_id, v_w.farmer_id, -v_charged, 'void_reversal', p_id, btrim(p_reason), v_me.id);
  end if;

  update public.supply_withdrawals
  set status = 'void', void_reason = btrim(p_reason), voided_by = v_me.id,
      voided_at = now(), updated_at = now()
  where id = p_id;
end;
$$;

-- เจ้าหน้าที่เพิ่ม/แก้สินค้าในคลัง (ไม่แก้จำนวนคงเหลือตรงนี้ ใช้ receive_supply_stock)
create or replace function public.upsert_supply_catalog_item(
  p_id uuid,
  p_name text,
  p_category text,
  p_unit text,
  p_unit_price numeric,
  p_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_id uuid;
begin
  if p_id is null then
    insert into public.supply_catalog (group_id, name, category, unit, unit_price, active)
    values (v_me.group_id, btrim(p_name), coalesce(p_category, 'อื่นๆ'), btrim(p_unit), coalesce(p_unit_price, 0), coalesce(p_active, true))
    returning id into v_id;
  else
    update public.supply_catalog
    set name = btrim(p_name), category = coalesce(p_category, category), unit = btrim(p_unit),
        unit_price = coalesce(p_unit_price, unit_price), active = coalesce(p_active, active), updated_at = now()
    where id = p_id and group_id = v_me.group_id
    returning id into v_id;
    if v_id is null then
      raise exception 'ไม่พบสินค้านี้ในคลังของกลุ่ม';
    end if;
  end if;
  return v_id;
end;
$$;

-- เจ้าหน้าที่รับของเข้าคลัง
create or replace function public.receive_supply_stock(p_catalog_id uuid, p_qty numeric, p_note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'จำนวนที่รับเข้าต้องมากกว่า 0';
  end if;
  update public.supply_catalog
  set stock_qty = stock_qty + p_qty, updated_at = now()
  where id = p_catalog_id and group_id = v_me.group_id;
  if not found then
    raise exception 'ไม่พบสินค้านี้ในคลังของกลุ่ม';
  end if;
  insert into public.supply_stock_moves (group_id, catalog_id, change_qty, kind, note, created_by)
  values (v_me.group_id, p_catalog_id, p_qty, 'receive', coalesce(btrim(p_note), ''), v_me.id);
end;
$$;

-- เจ้าหน้าที่บันทึกการเคลียร์ยอดค้าง (จ่ายสด / หักจากส่วนแบ่งการขาย / ปรับยอด)
create or replace function public.record_member_credit(
  p_farmer_id uuid,
  p_amount numeric,
  p_kind text,
  p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles := public.supply_require_officer();
  v_id uuid;
begin
  if p_kind not in ('cash_repayment', 'sale_deduction', 'adjustment') then
    raise exception 'ประเภทรายการไม่ถูกต้อง';
  end if;
  if p_amount is null or p_amount = 0 or (p_kind <> 'adjustment' and p_amount < 0) then
    raise exception 'ยอดเงินไม่ถูกต้อง';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = p_farmer_id and role = 'farmer' and group_id = v_me.group_id
  ) then
    raise exception 'ไม่พบเกษตรกรคนนี้ในกลุ่มของคุณ';
  end if;
  insert into public.member_credit_ledger (group_id, farmer_id, amount, kind, note, created_by)
  values (v_me.group_id, p_farmer_id, p_amount, p_kind, coalesce(btrim(p_note), ''), v_me.id)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.set_member_credit_limit(p_farmer_id uuid, p_limit numeric)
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
  insert into public.member_credit_limits (farmer_id, group_id, credit_limit, updated_by, updated_at)
  values (p_farmer_id, v_me.group_id, p_limit, v_me.id, now())
  on conflict (farmer_id) do update
  set credit_limit = excluded.credit_limit, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 8) สิทธิ์ (RLS) · อ่านได้ตามกลุ่ม · เขียนผ่านฟังก์ชันเท่านั้น
-- ─────────────────────────────────────────────────────────────
alter table public.supply_catalog enable row level security;
alter table public.supply_stock_moves enable row level security;
alter table public.supply_withdrawal_items enable row level security;
alter table public.member_credit_ledger enable row level security;
alter table public.member_credit_limits enable row level security;
alter table public.supply_counters enable row level security;

revoke all on table public.supply_catalog, public.supply_stock_moves, public.supply_withdrawal_items,
  public.member_credit_ledger, public.member_credit_limits, public.supply_counters
  from anon, authenticated;
revoke all on table public.member_credit_balances from anon, authenticated;

grant select on table public.supply_catalog, public.supply_stock_moves, public.supply_withdrawal_items,
  public.member_credit_ledger, public.member_credit_limits, public.member_credit_balances
  to authenticated;

-- นโยบายลบเดิมของ kuy: ลบได้เฉพาะรายการแบบเก่าที่เจ้าหน้าที่บันทึกตรง (ไม่มีสต็อก/ยอดค้างผูกอยู่)
-- รายการตามโฟลว์ใหม่ห้ามลบ ใช้ void_supply_withdrawal แทน
drop policy if exists supply_withdrawals_delete_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_delete_officer_group
  on public.supply_withdrawals
  for delete
  to authenticated
  using (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
    and source = 'officer_direct'
  );

drop policy if exists supply_catalog_select_group on public.supply_catalog;
create policy supply_catalog_select_group on public.supply_catalog
  for select to authenticated
  using (group_id = public.current_profile_group_id());

drop policy if exists supply_stock_moves_select_officer on public.supply_stock_moves;
create policy supply_stock_moves_select_officer on public.supply_stock_moves
  for select to authenticated
  using (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id());

drop policy if exists supply_withdrawal_items_select_visible on public.supply_withdrawal_items;
create policy supply_withdrawal_items_select_visible on public.supply_withdrawal_items
  for select to authenticated
  using (exists (select 1 from public.supply_withdrawals as w where w.id = withdrawal_id));

drop policy if exists member_credit_ledger_select on public.member_credit_ledger;
create policy member_credit_ledger_select on public.member_credit_ledger
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
  );

drop policy if exists member_credit_limits_select on public.member_credit_limits;
create policy member_credit_limits_select on public.member_credit_limits
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
  );

-- ฟังก์ชันภายใน: ไม่ให้แอปเรียกตรง
revoke all on function public.next_supply_no(text, text) from public, anon, authenticated;
revoke all on function public.supply_caller() from public, anon, authenticated;
revoke all on function public.supply_require_officer() from public, anon, authenticated;
revoke all on function public.supply_create_request(uuid, text, uuid, text, jsonb, date, text) from public, anon, authenticated;
revoke all on function public.set_supply_withdrawal_scope() from public, anon, authenticated;

-- ฟังก์ชันที่แอปเรียก: เฉพาะผู้ที่ล็อกอินแล้ว
revoke all on function public.submit_supply_request(jsonb, date, text) from public, anon;
revoke all on function public.create_supply_walkin(uuid, jsonb, text) from public, anon;
revoke all on function public.cancel_supply_request(uuid) from public, anon;
revoke all on function public.approve_supply_withdrawal(uuid, text, jsonb, text) from public, anon;
revoke all on function public.reject_supply_request(uuid, text) from public, anon;
revoke all on function public.hand_over_supply_withdrawal(uuid, jsonb, boolean, text) from public, anon;
revoke all on function public.confirm_supply_receipt(uuid) from public, anon;
revoke all on function public.void_supply_withdrawal(uuid, text) from public, anon;
revoke all on function public.upsert_supply_catalog_item(uuid, text, text, text, numeric, boolean) from public, anon;
revoke all on function public.receive_supply_stock(uuid, numeric, text) from public, anon;
revoke all on function public.record_member_credit(uuid, numeric, text, text) from public, anon;
revoke all on function public.set_member_credit_limit(uuid, numeric) from public, anon;

grant execute on function public.submit_supply_request(jsonb, date, text) to authenticated;
grant execute on function public.create_supply_walkin(uuid, jsonb, text) to authenticated;
grant execute on function public.cancel_supply_request(uuid) to authenticated;
grant execute on function public.approve_supply_withdrawal(uuid, text, jsonb, text) to authenticated;
grant execute on function public.reject_supply_request(uuid, text) to authenticated;
grant execute on function public.hand_over_supply_withdrawal(uuid, jsonb, boolean, text) to authenticated;
grant execute on function public.confirm_supply_receipt(uuid) to authenticated;
grant execute on function public.void_supply_withdrawal(uuid, text) to authenticated;
grant execute on function public.upsert_supply_catalog_item(uuid, text, text, text, numeric, boolean) to authenticated;
grant execute on function public.receive_supply_stock(uuid, numeric, text) to authenticated;
grant execute on function public.record_member_credit(uuid, numeric, text, text) to authenticated;
grant execute on function public.set_member_credit_limit(uuid, numeric) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 9) Realtime: ให้คำขอใหม่และจำนวนในคลังเด้งขึ้นทันที
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'supply_withdrawals') then
      alter publication supabase_realtime add table public.supply_withdrawals;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'supply_catalog') then
      alter publication supabase_realtime add table public.supply_catalog;
    end if;
  end if;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- 10) ข้อมูลตัวอย่างในคลังกลุ่มผักไหม (is_sample = true · แก้หรือปิดได้ภายหลัง)
-- ─────────────────────────────────────────────────────────────
with seeded as (
  insert into public.supply_catalog (group_id, name, category, unit, unit_price, stock_qty, is_sample)
  values
    ('pakmai', 'เมล็ดพันธุ์ข้าวหอมมะลิ 105', 'เมล็ดพันธุ์', 'กก.', 28, 1500, true),
    ('pakmai', 'เมล็ดพันธุ์ข้าว กข6', 'เมล็ดพันธุ์', 'กก.', 25, 800, true),
    ('pakmai', 'ปุ๋ยอินทรีย์อัดเม็ด (50 กก.)', 'ปุ๋ย', 'กระสอบ', 350, 120, true),
    ('pakmai', 'ปุ๋ยหมักชีวภาพ (25 กก.)', 'ปุ๋ย', 'กระสอบ', 150, 80, true),
    ('pakmai', 'โดโลไมท์ปรับปรุงดิน (50 กก.)', 'ปุ๋ย', 'กระสอบ', 90, 60, true),
    ('pakmai', 'น้ำหมักชีวภาพ', 'สารชีวภัณฑ์', 'ลิตร', 40, 200, true),
    ('pakmai', 'เชื้อไตรโคเดอร์มา', 'สารชีวภัณฑ์', 'กก.', 120, 30, true)
  on conflict (group_id, name) do nothing
  returning id, group_id, stock_qty
)
insert into public.supply_stock_moves (group_id, catalog_id, change_qty, kind, note)
select group_id, id, stock_qty, 'receive', 'ยอดตั้งต้น (ข้อมูลตัวอย่าง)'
from seeded
where stock_qty > 0;

commit;
