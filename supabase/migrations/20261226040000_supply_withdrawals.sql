begin;

create table if not exists public.supply_withdrawals (
  id uuid primary key default gen_random_uuid(),
  farmer_id uuid not null references public.profiles(id) on delete cascade,
  group_id text not null,
  item_summary text not null check (length(btrim(item_summary)) > 0),
  total_amount numeric(12,2),
  note text not null default '',
  receipt_photo_url text,
  withdrawn_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists supply_withdrawals_group_withdrawn_idx
  on public.supply_withdrawals (group_id, withdrawn_at desc);

create index if not exists supply_withdrawals_farmer_withdrawn_idx
  on public.supply_withdrawals (farmer_id, withdrawn_at desc);

create or replace function public.set_supply_withdrawal_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group_id text;
begin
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

drop trigger if exists set_supply_withdrawal_scope_before_insert on public.supply_withdrawals;
create trigger set_supply_withdrawal_scope_before_insert
  before insert on public.supply_withdrawals
  for each row execute function public.set_supply_withdrawal_scope();

alter table public.supply_withdrawals enable row level security;
revoke all on table public.supply_withdrawals from anon, authenticated;
grant select, insert, delete on table public.supply_withdrawals to authenticated;

drop policy if exists supply_withdrawals_select_self_or_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_select_self_or_officer_group
  on public.supply_withdrawals
  for select
  to authenticated
  using (
    farmer_id = (select auth.uid())
    or (
      public.current_profile_role() = 'officer'
      and group_id = public.current_profile_group_id()
    )
  );

drop policy if exists supply_withdrawals_insert_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_insert_officer_group
  on public.supply_withdrawals
  for insert
  to authenticated
  with check (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
    and created_by = (select auth.uid())
  );

drop policy if exists supply_withdrawals_delete_officer_group on public.supply_withdrawals;
create policy supply_withdrawals_delete_officer_group
  on public.supply_withdrawals
  for delete
  to authenticated
  using (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
  );

revoke all on function public.set_supply_withdrawal_scope() from public, anon, authenticated;

commit;
