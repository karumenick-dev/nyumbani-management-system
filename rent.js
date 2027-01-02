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

export const amountOwed = tenant => rentsFrom(tenant, monthsOwed(tenant)).reduce((sum, rent) => sum + rent, 0);