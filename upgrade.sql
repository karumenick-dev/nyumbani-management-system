-- Run once in the Supabase SQL Editor on an existing project, BEFORE publishing the new code.
-- It keeps former tenants and old rents. Nothing already saved is changed or removed.
alter table public.tenants add column if not exists "movedOut" date;
alter table public.tenants add column if not exists "rentHistory" jsonb not null default '[]';

-- A unit can be let again once its tenant has moved out
drop index if exists public.one_tenant_per_unit;
create unique index one_tenant_per_unit on public.tenants (user_id, lower(btrim(unit))) where "movedOut" is null;