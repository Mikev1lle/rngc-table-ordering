-- Apply this migration to an existing RNGC Supabase project before deploying
-- the hardened application. It deliberately excludes the menu/demo seed inserts.

alter table public.members enable row level security;
alter table public.members add column if not exists phone text;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'members'
  loop execute format('drop policy %I on public.members', p.policyname); end loop;
end $$;
revoke all on public.members from public, anon, authenticated;

alter table public.menu_items enable row level security;
drop policy if exists "staff update menu" on public.menu_items;
drop policy if exists "read menu" on public.menu_items;
create policy "read menu" on public.menu_items for select using (true);
revoke all on public.menu_items from public, anon, authenticated;
grant select on public.menu_items to anon, authenticated;

alter table public.deals enable row level security;
drop policy if exists "read deals" on public.deals;
create policy "read deals" on public.deals for select using (true);
revoke all on public.deals from public, anon, authenticated;
grant select on public.deals to anon, authenticated;

alter table public.orders enable row level security;
drop policy if exists "orders select" on public.orders;
drop policy if exists "orders insert" on public.orders;
drop policy if exists "orders update" on public.orders;
drop policy if exists "orders delete" on public.orders;
revoke all on public.orders from public, anon, authenticated;
grant all on public.orders to service_role;

alter table public.waiter_calls enable row level security;
drop policy if exists "waiter_calls select" on public.waiter_calls;
drop policy if exists "waiter_calls insert" on public.waiter_calls;
drop policy if exists "waiter_calls update" on public.waiter_calls;
revoke all on public.waiter_calls from public, anon, authenticated;
grant all on public.waiter_calls to service_role;

alter table public.reservations enable row level security;
alter table public.reservations add column if not exists confirmation_hash text;
alter table public.reservations add column if not exists confirmation_attempts int not null default 0;
alter table public.reservations add column if not exists confirmation_expires_at timestamptz;
drop policy if exists "reservations select" on public.reservations;
drop policy if exists "reservations insert" on public.reservations;
drop policy if exists "reservations update" on public.reservations;
revoke all on public.reservations from public, anon, authenticated;
grant all on public.reservations to service_role;

create table if not exists public.member_auth_attempts(
  member_key text primary key,
  attempt_count int not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz
);
alter table public.member_auth_attempts enable row level security;
revoke all on public.member_auth_attempts from public, anon, authenticated;

create or replace function public.verify_member(p_no text, p_name text, p_pin text)
returns table(member_no text, name text, card_last4 text)
language plpgsql security definer set search_path=public as $$
declare
  attempt_key text := trim(coalesce(p_no, ''));
  attempt_row public.member_auth_attempts%rowtype;
begin
  insert into public.member_auth_attempts(member_key) values (attempt_key)
    on conflict (member_key) do nothing;
  select * into attempt_row from public.member_auth_attempts where member_key = attempt_key for update;
  if attempt_row.window_started_at < now() - interval '15 minutes' then
    update public.member_auth_attempts set attempt_count = 0, window_started_at = now(), blocked_until = null
      where member_key = attempt_key;
    attempt_row.attempt_count := 0;
    attempt_row.blocked_until := null;
  end if;
  if attempt_row.blocked_until is not null and attempt_row.blocked_until > now() then return; end if;
  return query select m.member_no, m.name, m.card_last4 from public.members m
    where m.member_no = trim(p_no) and lower(m.name) = lower(trim(p_name)) and m.pin = p_pin;
  if not found then
    update public.member_auth_attempts set attempt_count = attempt_count + 1,
      blocked_until = case when attempt_count + 1 >= 5 then now() + interval '15 minutes' else null end
      where member_key = attempt_key;
  else
    delete from public.member_auth_attempts where member_key = attempt_key;
  end if;
end
$$;
revoke all on function public.verify_member(text, text, text) from public, anon, authenticated;
grant execute on function public.verify_member(text, text, text) to service_role;
