-- =============================================================================
-- RNGC Manager RBAC, Audit Logging & Order Metadata Migration
-- Apply AFTER schema.sql and security-hardening.sql
-- No hardcoded secrets or passwords.
-- =============================================================================

-- 1. Extend orders table with structured waiter note, split bill & cancel fields
alter table public.orders add column if not exists waiter_note text;
alter table public.orders add column if not exists split_ways int not null default 1;
alter table public.orders add column if not exists split_phones jsonb not null default '[]'::jsonb;
alter table public.orders add column if not exists cancel_reason text;
alter table public.orders add column if not exists cancelled_at timestamptz;

-- 2. Make verify_member work with Member No. + PIN only (p_name optional)
create or replace function public.verify_member(p_no text, p_name text default null, p_pin text default null)
returns table(member_no text, name text, card_last4 text)
language plpgsql security definer set search_path = public as $$
declare
  attempt_key text := trim(coalesce(p_no, ''));
  attempt_row public.member_auth_attempts%rowtype;
  clean_name text := nullif(lower(trim(coalesce(p_name, ''))), '');
begin
  if attempt_key = '' or coalesce(p_pin, '') = '' then
    return;
  end if;

  insert into public.member_auth_attempts(member_key) values (attempt_key)
    on conflict (member_key) do nothing;
  select * into attempt_row from public.member_auth_attempts where member_key = attempt_key for update;

  if attempt_row.window_started_at < now() - interval '15 minutes' then
    update public.member_auth_attempts
      set attempt_count = 0, window_started_at = now(), blocked_until = null
      where member_key = attempt_key;
    attempt_row.attempt_count := 0;
    attempt_row.blocked_until := null;
  end if;

  if attempt_row.blocked_until is not null and attempt_row.blocked_until > now() then
    return;
  end if;

  return query
    select m.member_no, m.name, m.card_last4
    from public.members m
    where m.member_no = attempt_key
      and m.pin = p_pin
      and (clean_name is null or lower(m.name) = clean_name);

  if not found then
    update public.member_auth_attempts
      set attempt_count = attempt_count + 1,
          blocked_until = case when attempt_count + 1 >= 5 then now() + interval '15 minutes' else null end
      where member_key = attempt_key;
  else
    delete from public.member_auth_attempts where member_key = attempt_key;
  end if;
end
$$;

revoke all on function public.verify_member(text, text, text) from public, anon, authenticated;
grant execute on function public.verify_member(text, text, text) to service_role;

-- 3. Manager profiles (strictly tied to Supabase Auth auth.users)
create table if not exists public.manager_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null default 'manager' check (role in ('owner', 'manager')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.manager_profiles enable row level security;
revoke all on public.manager_profiles from public, anon, authenticated;
grant select on public.manager_profiles to authenticated;
grant all on public.manager_profiles to service_role;

drop policy if exists "manager_profiles_self_read" on public.manager_profiles;
create policy "manager_profiles_self_read"
  on public.manager_profiles
  for select
  to authenticated
  using (user_id = auth.uid() and active = true);

-- 4. Access & permission audit logs (immutable append by service_role; read by active managers)
create table if not exists public.access_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role text,
  action text not null,
  target text not null,
  status_code int not null,
  metadata jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);

alter table public.access_audit_logs enable row level security;
revoke all on public.access_audit_logs from public, anon, authenticated;
grant select on public.access_audit_logs to authenticated;
grant all on public.access_audit_logs to service_role;

drop policy if exists "audit_logs_manager_read" on public.access_audit_logs;
create policy "audit_logs_manager_read"
  on public.access_audit_logs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.manager_profiles mp
      where mp.user_id = auth.uid()
        and mp.active = true
        and mp.role in ('owner', 'manager')
    )
  );

-- 5. Helper RPC for checking manager access under RLS
create or replace function public.is_active_manager(p_uid uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.manager_profiles
    where user_id = p_uid
      and active = true
      and role in ('owner', 'manager')
  );
$$;

revoke all on function public.is_active_manager(uuid) from public, anon;
grant execute on function public.is_active_manager(uuid) to authenticated, service_role;

-- 6. Owner bootstrap snippet (safe, no hardcoded password)
-- Step A: Create the user aokech527@gmail.com in Supabase Dashboard -> Authentication -> Users
--         (Invite user or set password interactively in Supabase Auth).
-- Step B: Run this statement to grant owner role in public.manager_profiles:
insert into public.manager_profiles (user_id, email, role, active)
select u.id, lower(u.email), 'owner', true
from auth.users u
where lower(u.email) = 'aokech527@gmail.com'
on conflict (user_id) do update
  set role = 'owner',
      active = true,
      updated_at = now();
