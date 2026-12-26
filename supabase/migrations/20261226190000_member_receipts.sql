-- ทะเบียนใบเสร็จของสมาชิก: รวมไว้ที่เดียว เรียงตามเวลาที่สร้าง/อัปโหลด
--   kind = 'withdrawal' : ใบเสร็จออนไลน์ของการเบิก ระบบออกให้เองตอนส่งมอบของ (ไม่มีใครกดสร้าง/แก้เองได้)
--   kind = 'external'   : รูปใบเสร็จของที่ซื้อจากข้างนอก อัปโหลดจากหน้าบันทึกประจำวัน
-- ใบเสร็จไม่ถูกลบ: ยกเลิกได้อย่างเดียว (status = 'void') และยังเห็นอยู่พร้อมเหตุผล
-- ดูได้: เกษตรกรเห็นของตัวเอง · เจ้าหน้าที่เห็นของทุกคนในกลุ่ม
-- รันซ้ำได้ (idempotent) · ต้องรันหลัง 20261226130000_supply_withdrawal_workflow.sql

create table if not exists public.member_receipts (
  id uuid primary key default gen_random_uuid(),
  group_id text not null,
  farmer_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('withdrawal', 'external')),
  withdrawal_id uuid unique references public.supply_withdrawals(id) on delete cascade,
  receipt_no text not null default '',
  section text check (section is null or section in ('input', 'selfMade')),
  title text not null default '',
  items jsonb not null default '[]'::jsonb,
  amount numeric(12,2),
  image_data text check (image_data is null or length(image_data) <= 3000000),
  note text not null default '',
  approved_by_name text,
  handed_over_by_name text,
  handed_over_at timestamptz,
  received_at timestamptz,
  closed_by_officer boolean not null default false,
  status text not null default 'active' check (status in ('active', 'void')),
  void_reason text,
  voided_by uuid references public.profiles(id),
  voided_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (kind <> 'withdrawal' or withdrawal_id is not null),
  check (kind <> 'external' or image_data is not null)
);

create index if not exists member_receipts_farmer_created_idx
  on public.member_receipts (farmer_id, created_at desc);
create index if not exists member_receipts_group_created_idx
  on public.member_receipts (group_id, created_at desc);

alter table public.member_receipts enable row level security;
revoke all on table public.member_receipts from anon, authenticated;
grant select on table public.member_receipts to authenticated;

drop policy if exists member_receipts_select on public.member_receipts;
create policy member_receipts_select on public.member_receipts
  for select to authenticated
  using (
    farmer_id = (select auth.uid())
    or (public.current_profile_role() = 'officer' and group_id = public.current_profile_group_id())
  );
-- ไม่มี policy insert/update/delete: เขียนได้ผ่านฟังก์ชันด้านล่างเท่านั้น

-- ---------- ใบเสร็จออนไลน์ของการเบิก (ออกอัตโนมัติ) ----------
create or replace function public.issue_withdrawal_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
  v_amount numeric(12,2);
begin
  if new.slip_no is null then
    return new;
  end if;

  if new.status in ('handed_over', 'completed') then
    select
      coalesce(jsonb_agg(jsonb_build_object(
        'name', i.item_name,
        'qty', coalesce(i.handed_qty, i.approved_qty, i.requested_qty),
        'unit', i.unit,
        'unit_price', i.unit_price,
        'amount', round(coalesce(i.handed_qty, i.approved_qty, i.requested_qty) * coalesce(i.unit_price, 0), 2)
      ) order by i.created_at), '[]'::jsonb),
      sum(round(coalesce(i.handed_qty, i.approved_qty, i.requested_qty) * coalesce(i.unit_price, 0), 2))
    into v_items, v_amount
    from public.supply_withdrawal_items as i
    where i.withdrawal_id = new.id and coalesce(i.handed_qty, 0) > 0;

    insert into public.member_receipts (
      group_id, farmer_id, kind, withdrawal_id, receipt_no, title, items, amount,
      approved_by_name, handed_over_by_name, handed_over_at, received_at, closed_by_officer,
      created_by, created_at
    )
    values (
      new.group_id, new.farmer_id, 'withdrawal', new.id, new.slip_no, 'ใบเสร็จการเบิกจากวิสาหกิจ',
      v_items, v_amount, new.approved_by_name,
      (select p.full_name from public.profiles as p where p.id = new.handed_over_by),
      new.handed_over_at, new.received_at, new.closed_by_officer,
      new.handed_over_by, coalesce(new.handed_over_at, now())
    )
    on conflict (withdrawal_id) do update
    set received_at = excluded.received_at,
        closed_by_officer = excluded.closed_by_officer;
  elsif new.status = 'void' then
    update public.member_receipts
    set status = 'void', void_reason = new.void_reason, voided_by = new.voided_by, voided_at = coalesce(new.voided_at, now())
    where withdrawal_id = new.id and status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists issue_withdrawal_receipt on public.supply_withdrawals;
create trigger issue_withdrawal_receipt
  after insert or update of status, received_at on public.supply_withdrawals
  for each row execute function public.issue_withdrawal_receipt();

-- ใบเสร็จย้อนหลังของรายการที่ส่งมอบไปแล้วก่อนมีตารางนี้
insert into public.member_receipts (
  group_id, farmer_id, kind, withdrawal_id, receipt_no, title, items, amount,
  approved_by_name, handed_over_by_name, handed_over_at, received_at, closed_by_officer,
  status, void_reason, voided_by, voided_at, created_by, created_at
)
select
  w.group_id, w.farmer_id, 'withdrawal', w.id, w.slip_no, 'ใบเสร็จการเบิกจากวิสาหกิจ',
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'name', i.item_name, 'qty', i.handed_qty, 'unit', i.unit, 'unit_price', i.unit_price,
      'amount', round(i.handed_qty * coalesce(i.unit_price, 0), 2)
    ) order by i.created_at)
    from public.supply_withdrawal_items as i
    where i.withdrawal_id = w.id and coalesce(i.handed_qty, 0) > 0
  ), '[]'::jsonb),
  (select sum(round(i.handed_qty * coalesce(i.unit_price, 0), 2))
   from public.supply_withdrawal_items as i
   where i.withdrawal_id = w.id and coalesce(i.handed_qty, 0) > 0),
  w.approved_by_name,
  (select p.full_name from public.profiles as p where p.id = w.handed_over_by),
  w.handed_over_at, w.received_at, w.closed_by_officer,
  case when w.status = 'void' then 'void' else 'active' end,
  w.void_reason, w.voided_by, w.voided_at,
  w.handed_over_by, coalesce(w.handed_over_at, w.created_at)
from public.supply_withdrawals as w
where w.slip_no is not null
  and w.handed_over_at is not null
  and w.status in ('handed_over', 'completed', 'void')
on conflict (withdrawal_id) do nothing;

-- ---------- รูปใบเสร็จของที่ซื้อจากข้างนอก ----------
-- เกษตรกรอัปโหลดของตัวเอง หรือเจ้าหน้าที่ในกลุ่มอัปโหลดแทน
create or replace function public.add_external_receipt(
  p_farmer_id uuid,
  p_image text,
  p_section text default null,
  p_receipt_no text default '',
  p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles;
  v_farmer public.profiles;
  v_id uuid;
begin
  v_me := public.supply_caller();
  select * into v_farmer from public.profiles where id = coalesce(p_farmer_id, v_me.id);
  if v_farmer.id is null then
    raise exception 'ไม่พบเกษตรกรรายนี้';
  end if;
  if v_farmer.id <> v_me.id
     and not (v_me.role = 'officer' and v_me.group_id = v_farmer.group_id) then
    raise exception 'อัปโหลดใบเสร็จได้เฉพาะของตัวเอง หรือเจ้าหน้าที่ของกลุ่มเท่านั้น';
  end if;
  if p_image is null or length(btrim(p_image)) = 0 then
    raise exception 'กรุณาแนบรูปใบเสร็จ';
  end if;
  if length(p_image) > 3000000 then
    raise exception 'รูปใบเสร็จใหญ่เกินไป ลองถ่ายใหม่ให้เล็กลง';
  end if;

  insert into public.member_receipts (group_id, farmer_id, kind, receipt_no, section, title, image_data, note, created_by)
  values (
    coalesce(v_farmer.group_id, v_me.group_id), v_farmer.id, 'external',
    btrim(coalesce(p_receipt_no, '')),
    case when p_section in ('input', 'selfMade') then p_section else null end,
    case when p_section = 'selfMade' then 'ใบเสร็จวัตถุดิบน้ำหมัก/สารชีวภัณฑ์' else 'ใบเสร็จปุ๋ย/ปัจจัยที่ซื้อ' end,
    p_image, btrim(coalesce(p_note, '')), v_me.id
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- ยกเลิกรูปใบเสร็จที่แนบผิด (ไม่ลบ ยังเห็นอยู่ว่ายกเลิก)
create or replace function public.void_external_receipt(p_id uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.profiles;
  v_r public.member_receipts;
begin
  v_me := public.supply_caller();
  select * into v_r from public.member_receipts where id = p_id for update;
  if v_r.id is null or v_r.kind <> 'external' then
    raise exception 'ไม่พบใบเสร็จนี้';
  end if;
  if v_r.farmer_id <> v_me.id
     and not (v_me.role = 'officer' and v_me.group_id = v_r.group_id) then
    raise exception 'ยกเลิกได้เฉพาะใบเสร็จของตัวเอง หรือเจ้าหน้าที่ของกลุ่มเท่านั้น';
  end if;
  if v_r.status = 'void' then
    return;
  end if;
  update public.member_receipts
  set status = 'void',
      void_reason = coalesce(nullif(btrim(p_reason), ''), 'ลบรูปออกจากบันทึก'),
      voided_by = v_me.id,
      voided_at = now()
  where id = p_id;
end;
$$;

revoke all on function public.issue_withdrawal_receipt() from public, anon, authenticated;
revoke all on function public.add_external_receipt(uuid, text, text, text, text) from public, anon;
revoke all on function public.void_external_receipt(uuid, text) from public, anon;
grant execute on function public.add_external_receipt(uuid, text, text, text, text) to authenticated;
grant execute on function public.void_external_receipt(uuid, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_receipts') then
    alter publication supabase_realtime add table public.member_receipts;
  end if;
end;
$$;
