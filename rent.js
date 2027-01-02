// Monthly rent cycle. "Rent due date" is the next date on which the tenant has to pay.
import { today } from './reports.js';
import { rentOf } from './ui.js';

export const formatDate = date => date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

// Rent stops falling due on the day a tenant moves out
const cutoff = tenant => tenant.movedOut || today();

// A Paid tenant becomes Overdue the day after the due date. Wording such as "Pending" is left alone.
export function applyMonthlyReset(tenant) {
    const due = new Date(tenant.rentDueDate);
    const passed = !Number.isNaN(due.getTime()) && due.toLocaleDateString('en-CA') < cutoff(tenant);
    return tenant.status === 'Paid' && passed ? { ...tenant, status: 'Overdue' } : tenant;
}

const daysIn = (year, month) => new Date(year, month + 1, 0).getDate();

// The due date moved on by one month (or back, with step -1). usualDay brings "31st" back after a short month has cut it to the 28th or 30th.
export function nextDueDate(text, usualDay = 0, step = 1) {
    const due = new Date(text);
    if (Number.isNaN(due.getTime())) return null;
    const year = due.getFullYear();
    const month = due.getMonth();
    const cutShort = due.getDate() === daysIn(year, month) && usualDay > due.getDate();
    const day = cutShort ? usualDay : due.getDate();
    return { date: formatDate(new Date(year, month + step, Math.min(day, daysIn(year, month + step)))), day };
}

// How many due dates have gone by without payment
export function passedDueDates(tenant) {
    let text = tenant.rentDueDate;
    let usualDay = tenant.payments?.at(-1)?.dueDay;
    let count = 0;
    while (count < 600) {
        const due = new Date(text);
        if (Number.isNaN(due.getTime()) || due.toLocaleDateString('en-CA') >= cutoff(tenant)) break;
        count++;
        ({ date: text, day: usualDay } = nextDueDate(text, usualDay));
    }
    return count;
}

// An overdue tenant owes at least one month, even with no usable due date
export const monthsOwed = tenant =>
    (tenant.status || '').toLowerCase() === 'paid' ? 0 : Math.max(1, passedDueDates(tenant));

// The rent charged for each of the next `count` due dates, oldest first.
// rentHistory holds earlier rents: { before: '2027-03-01', rent } applies to due dates before that day.
export function rentsFrom(tenant, count) {
    let text = tenant.rentDueDate;
    let usualDay = tenant.payments?.at(-1)?.dueDay;
    const rents = [];
    for (let i = 0; i < count; i++) {
        const due = new Date(text);
        const day = Number.isNaN(due.getTime()) ? today() : due.toLocaleDateString('en-CA');
        const old = (tenant.rentHistory || []).find(change => day < change.before);
        rents.push(old ? Number(old.rent) : rentOf(tenant));
        const next = nextDueDate(text, usualDay);
        if (next) ({ date: text, day: usualDay } = next);
    }
    return rents;
}

// Money is compared in cents, which computers add up exactly
const cents = amount => Math.round((Number(amount) || 0) * 100);

// partPaid is what has already been paid towards the month due on rentDueDate
export function amountOwed(tenant) {
    const rents = rentsFrom(tenant, monthsOwed(tenant));
    if (!rents.length) return 0;
    return Math.max(0, rents.reduce((sum, rent) => sum + cents(rent), 0) - cents(tenant.partPaid)) / 100;
}

// Shares a payment out, oldest month first. Any part of a month left over is carried as credit.
// Each entry remembers the credit there was before it, so that removing it can put it back.
// Returns null if the amount is larger than all the months given.
export function allocate(rents, credit, amount) {
    let held = cents(credit);
    let left = cents(amount);
    const entries = [];
    for (let i = 0; left > 0; i++) {
        if (i >= rents.length) return null;
        const needed = Math.max(0, cents(rents[i]) - held);
        const full = left >= needed;
        const used = full ? needed : left;
        entries.push({ amount: used / 100, credit: held / 100, full });
        left -= used;
        held = full ? 0 : held + used;
    }
    return { entries, credit: held / 100 };
}

// What is left of the deposit: less rent taken from it and any deductions
export function depositLeft(tenant) {
    const used = (tenant.payments || []).filter(p => p.method === 'Deposit').reduce((sum, p) => sum + cents(p.amount), 0);
    return (cents(tenant.deposit) - used - cents(tenant.depositDeducted)) / 100;
}