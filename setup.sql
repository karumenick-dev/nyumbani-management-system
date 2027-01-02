-- Run once in the Supabase SQL Editor.
-- Column names are quoted so they match the names used in the JavaScript.

create table public.tenants (
    id bigint generated always as identity primary key,
    user_id uuid not null default auth.uid() references auth.users (id),
    unit text not null check (btrim(unit) <> ''),
    name text not null check (btrim(name) <> ''),
    phone text,
    "rentDueDate" text,
    status text not null check (status in ('Paid', 'Overdue')),
    payments jsonb not null default '[]',
    email text,
    "secondPhone" text,
    "monthlyRent" numeric(12,2) not null default 25000 check ("monthlyRent" > 0),
    "movedOut" date,
    "rentHistory" jsonb not null default '[]',
    "partPaid" numeric(12,2) not null default 0 check ("partPaid" >= 0),
    deposit numeric(12,2) not null default 0 check (deposit >= 0),
    "depositDeducted" numeric(12,2) not null default 0 check ("depositDeducted" >= 0),
    "depositNote" text,
    "depositRefundedOn" date,
    "lastReminder" date
);

-- One current tenant per unit
create unique index one_tenant_per_unit on public.tenants (user_id, lower(btrim(unit))) where "movedOut" is null;

create table public.defects (
    id bigint generated always as identity primary key,
    user_id uuid not null default auth.uid() references auth.users (id),
    unit text not null,
    description text not null,
    status text not null default 'Pending' check (status in ('Pending', 'IN PROGRESS', 'FIXED')),
    "reportedDate" date,
    "fixedDate" date,
    "tenantName" text
);

-- Only a signed-in owner can reach the data, and only their own rows.
alter table public.tenants enable row level security;
alter table public.defects enable row level security;

create policy "Owner manages own tenants" on public.tenants
    for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "Owner manages own defects" on public.defects
    for all to authenticated
    using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.tenants, public.defects from anon;
grant select, insert, update, delete on public.tenants, public.defects to authenticated;