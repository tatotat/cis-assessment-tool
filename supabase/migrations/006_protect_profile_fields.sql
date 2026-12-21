-- Migration 006 — Block privilege escalation through profiles
-- Run this in the Supabase SQL Editor on an existing project.
-- (Fresh installs: supabase/schema.sql already includes all of this.)
--
-- What this fixes:
--   1. HIGH: "Users can update their own profile" has no WITH CHECK and no
--      column restriction, so any signed-up user could PATCH their own row to
--      role = 'admin' (full admin takeover) or change organization_id (read
--      another organization's assessments through the org-member policies).
--      A trigger now rejects changes to role / organization_id made directly
--      through the API (roles anon / authenticated) unless the caller is an
--      admin. SECURITY DEFINER functions (make_first_admin) and the
--      service_role are not affected, so first-admin bootstrap still works.
--   2. Hardening: trigger/helper functions are not callable through the API,
--      handle_updated_at() gets a fixed search_path, and make_first_admin()
--      is closed to everyone once an admin exists.

-- ─── 1. Protect role and organization_id ──────────────────────────────────────
-- SECURITY INVOKER on purpose: current_user is then the role that ran the
-- UPDATE ('authenticated' for API calls, the function owner inside SECURITY
-- DEFINER functions such as make_first_admin, 'service_role' for the backend).
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.role is distinct from old.role
      or new.organization_id is distinct from old.organization_id)
     and current_user in ('anon', 'authenticated')
     and not public.is_admin() then
    raise exception 'not allowed to change role or organization'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_profile_fields() from public, anon, authenticated;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ─── 2. Function hardening ─────────────────────────────────────────────────────
alter function public.handle_updated_at() set search_path = public;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- make_first_admin(): never for anon; closed to everyone once an admin exists.
revoke execute on function public.make_first_admin() from public, anon;
do $$
begin
  if exists (select 1 from public.profiles where role = 'admin') then
    revoke execute on function public.make_first_admin() from authenticated;
  end if;
end $$;

-- Objects that only exist on some projects (created outside this repo).
do $$
begin
  if to_regprocedure('public.update_updated_at_column()') is not null then
    alter function public.update_updated_at_column() set search_path = public;
  end if;
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
