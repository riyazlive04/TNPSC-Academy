-- ============================================================================
-- TNPSC Mentors — guest practice (build-docs/features/guest-practice.md)
-- ----------------------------------------------------------------------------
-- A logged-out visitor on the public archive may take 3 free 20-question PYQ
-- tests, then has to sign up. Two counters, both server-side:
--
--   guest_test_usage  tests drawn per guest id (the HttpOnly `tm_guest` cookie)
--   guest_ip_usage    tests drawn per hashed IP per IST day; a loose cap,
--                     because Jio puts many students behind one IP
--
-- RLS ON with NO policies, grants revoked: only the Express server (service
-- role) touches these, through guest_take_test().
-- ============================================================================

create table if not exists public.guest_test_usage (
  guest_id   uuid primary key,
  tests_used int not null default 0 check (tests_used >= 0),
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);

create table if not exists public.guest_ip_usage (
  ip_hash text not null,
  day     date not null,
  tests   int  not null default 0,
  primary key (ip_hash, day)
);

alter table public.guest_test_usage enable row level security;
alter table public.guest_ip_usage   enable row level security;
-- The stack's ALTER DEFAULT PRIVILEGES hands anon/authenticated GRANT ALL on new tables.
revoke all on public.guest_test_usage from anon, authenticated;
revoke all on public.guest_ip_usage   from anon, authenticated;
grant select, insert, update, delete on public.guest_test_usage, public.guest_ip_usage to service_role;

-- Counts one test for this guest and IP, atomically. Returns the guest's new
-- tests_used, or -1 when the guest is at p_limit, -2 when the IP is at p_ip_limit
-- (nothing is counted in either case).
create or replace function public.guest_take_test(p_guest uuid, p_ip text, p_limit int, p_ip_limit int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used int;
  v_ip   int;
begin
  insert into guest_test_usage (guest_id, tests_used) values (p_guest, 1)
  on conflict (guest_id) do update
    set tests_used = guest_test_usage.tests_used + 1, last_seen = now()
    where guest_test_usage.tests_used < p_limit
  returning tests_used into v_used;
  if v_used is null then return -1; end if;

  insert into guest_ip_usage (ip_hash, day, tests)
  values (p_ip, (now() at time zone 'Asia/Kolkata')::date, 1)
  on conflict (ip_hash, day) do update
    set tests = guest_ip_usage.tests + 1
    where guest_ip_usage.tests < p_ip_limit
  returning tests into v_ip;
  if v_ip is null then
    update guest_test_usage set tests_used = tests_used - 1 where guest_id = p_guest;
    return -2;
  end if;

  return v_used;
end;
$$;

revoke all on function public.guest_take_test(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.guest_take_test(uuid, text, int, int) to service_role;
