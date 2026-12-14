begin;

create table if not exists public.farmer_followups (
  id uuid primary key default gen_random_uuid(),
  farmer_id uuid not null references public.profiles(id) on delete cascade,
  group_id text not null,
  title text not null check (length(btrim(title)) > 0),
  due_date date not null,
  note text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'no_activity', 'not_done')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists farmer_followups_group_status_due_idx
  on public.farmer_followups (group_id, status, due_date);
create index if not exists farmer_followups_group_resolved_idx
  on public.farmer_followups (group_id, resolved_at desc)
  where resolved_at is not null;

create or replace function public.set_farmer_followup_scope()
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
    raise exception 'An authenticated officer profile is required to manage follow-ups';
  end if;

  if not exists (
    select 1
    from public.profiles as farmer
    where farmer.id = new.farmer_id
      and farmer.role = 'farmer'
      and farmer.group_id = v_group_id
  ) then
    raise exception 'Officers can only manage follow-ups for farmers in their group';
  end if;

  if tg_op = 'INSERT' then
    new.group_id := v_group_id;
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.id is distinct from old.id
      or new.farmer_id is distinct from old.farmer_id then
      raise exception 'Follow-up identity cannot be changed';
    end if;
    new.group_id := old.group_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;

  new.updated_at := now();
  if new.status = 'pending' then
    new.resolved_at := null;
  elsif tg_op = 'INSERT' then
    new.resolved_at := now();
  elsif old.status = 'pending' then
    new.resolved_at := now();
  else
    new.resolved_at := old.resolved_at;
  end if;

  return new;
end;
$$;

drop trigger if exists set_farmer_followup_scope_before_write on public.farmer_followups;
create trigger set_farmer_followup_scope_before_write
  before insert or update on public.farmer_followups
  for each row execute function public.set_farmer_followup_scope();

alter table public.farmer_followups enable row level security;
revoke all on table public.farmer_followups from anon, authenticated;
grant select, insert, update on table public.farmer_followups to authenticated;

drop policy if exists farmer_followups_select_officer_group on public.farmer_followups;
create policy farmer_followups_select_officer_group
  on public.farmer_followups
  for select
  to authenticated
  using (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
  );

drop policy if exists farmer_followups_insert_officer_group on public.farmer_followups;
create policy farmer_followups_insert_officer_group
  on public.farmer_followups
  for insert
  to authenticated
  with check (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
    and created_by = (select auth.uid())
  );

drop policy if exists farmer_followups_update_officer_group on public.farmer_followups;
create policy farmer_followups_update_officer_group
  on public.farmer_followups
  for update
  to authenticated
  using (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
  )
  with check (
    public.current_profile_role() = 'officer'
    and group_id = public.current_profile_group_id()
  );

revoke all on function public.set_farmer_followup_scope() from public, anon, authenticated;

commit;
