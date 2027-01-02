-- Run once in the Supabase SQL Editor on an existing project (after upgrade.sql), BEFORE publishing the new code.
-- It adds part payments, deposits and SMS reminders. Nothing already saved is changed or removed.
alter table public.tenants
    add column if not exists "partPaid" numeric(12,2) not null default 0 check ("partPaid" >= 0),
    add column if not exists deposit numeric(12,2) not null default 0 check (deposit >= 0),
    add column if not exists "depositDeducted" numeric(12,2) not null default 0 check ("depositDeducted" >= 0),
    add column if not exists "depositNote" text,
    add column if not exists "depositRefundedOn" date,
    add column if not exists "lastReminder" date;