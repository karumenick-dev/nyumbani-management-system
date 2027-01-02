// The full-page form for adding and editing a tenant.
import { RENT_PER_UNIT, getTotalUnits, rentOf, normalizeUnit } from './ui.js';
import { today, monthName, downloadReceipt } from './reports.js';
import { getAllTenants, addTenant, updateTenant } from './api.js';
import { formatDate, nextDueDate, passedDueDates, rentsFrom, amountOwed, allocate, depositLeft } from './rent.js';

let editing = null; // the tenant being edited, or null when adding
let history = []; // payments as they will be saved
let recordAnother = false; // true when "Record a payment" has been clicked
let credit = 0; // already paid towards the oldest unpaid month
let dueBefore; // the saved due date, moved back for each payment removed
let onSaved = () => {};

const $ = id => document.getElementById(id);
const field = name => $('tenant-form').elements[name];

// Dates are stored as text such as "November 30, 2026"; the date picker needs "2026-11-30"
function toPicker(text) {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-CA');
}

function fromPicker(value) {
    return formatDate(new Date(`${value}T00:00:00`));
}

const rentChanged = () => Boolean(editing) && Number(field('monthlyRent').value) !== rentOf(editing);

// Old rents to remember: months that fell due before a change keep the old price
function rentHistory() {
    const past = editing?.rentHistory || [];
    return rentChanged() && field('keepOldRent').checked ? [...past, { before: today(), rent: rentOf(editing) }] : past;
}

// The tenant as the form would price them, counting from the given due date
const priced = rentDueDate => ({
    ...editing,
    rentDueDate,
    payments: history,
    partPaid: credit,
    monthlyRent: Number(field('monthlyRent').value),
    rentHistory: rentHistory(),
});

function showRentChoice() {
    const months = editing ? passedDueDates(editing) : 0;
    $('keep-rent').hidden = !(rentChanged() && months);
    if (!$('keep-rent').hidden) {
        $('keep-rent-text').textContent = `Charge the ${months} unpaid month${months > 1 ? 's' : ''} at the old rent (KSh ${rentOf(editing).toLocaleString()}). Untick if the old amount was a mistake.`;
    }
}

// Payment details are asked for when a tenant changes to Paid, or when another payment is added
function showPaymentFields() {
    const paid = field('status').value === 'Paid';
    const alreadyPaid = editing?.status === 'Paid';
    // a payment can be recorded whatever the status, since it may only be part of the rent
    const needed = recordAnother || (paid && !alreadyPaid);
    $('payment-fields').hidden = !needed;
    $('payment-fields').disabled = !needed;
    $('add-payment').hidden = !(editing && !needed);
    const months = editing ? passedDueDates(editing) : 0;
    const now = priced(dueBefore);
    const firstRent = months || credit ? rentsFrom(now, 1)[0] : Number(field('monthlyRent').value);
    // suggest the balance of the oldest month
    if (needed && !field('amount').value) field('amount').value = Math.round((firstRent - credit) * 100) / 100 || '';
    // start with the oldest unpaid month
    if (needed && !field('month').value && credit && history.at(-1)?.month) field('month').value = history.at(-1).month;
    if (needed && !field('month').value) {
        const behind = editing && passedDueDates(editing);
        field('month').value = (behind ? new Date(editing.rentDueDate).toLocaleDateString('en-CA') : today()).slice(0, 7);
    }
    const notes = [];
    if (needed && months > 1) notes.push(`${months} months owed (KSh ${amountOwed({ ...now, status: 'Overdue' }).toLocaleString()}). To pay several at once, enter the total.`);
    if (needed && credit) notes.push(`KSh ${credit.toLocaleString()} already paid towards the oldest month.`);
    $('arrears-note').textContent = notes.join(' ');
    showMonthWarning();
    showSplit();
}

// a part payment alone does not make a month paid
const monthAlreadyPaid = month => history.some(p => p.month === month && !p.part);

// Says where the money will go when it is not a whole number of months
function showSplit() {
    const month = field('month').value;
    const amount = Number(field('amount').value);
    const share = !$('payment-fields').hidden && month && amount > 0 ? allocate(rentsFrom(priced(dueBefore || today()), 24), credit, amount) : null;
    const last = share?.entries.at(-1);
    $('split-note').textContent = last && !last.full
        ? `Part payment: KSh ${last.amount.toLocaleString()} goes towards ${monthName(addMonths(month, share.entries.length - 1))}, and the balance stays owed.`
        : '';
}

// "2026-11" plus 2 -> "2027-01"
function addMonths(month, count) {
    const [year, number] = month.split('-').map(Number);
    return new Date(year, number - 1 + count, 1).toLocaleDateString('en-CA').slice(0, 7);
}

function showMonthWarning() {
    const month = field('month').value;
    const warn = !$('payment-fields').hidden && monthAlreadyPaid(month);
    $('month-warning').textContent = warn ? `${monthName(month)} already has a payment.` : '';
}

function showHistory() {
    $('payment-history').hidden = !editing?.payments?.length;
    const cell = text => {
        const td = document.createElement('td');
        td.textContent = text;
        return td;
    };
    // with part payments about, each one depends on those before it, so only the newest can be removed
    const linked = credit > 0 || history.some(p => p.part);
    const rows = history.map((payment, index) => {
        const row = document.createElement('tr');
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-delete';
        remove.textContent = 'Remove';
        remove.addEventListener('click', () => {
            const [removed] = history.splice(index, 1);
            if (removed.part || removed.credit) credit = removed.credit || 0;
            // if that payment moved the due date on, move it back
            const earlier = removed.dueDay && nextDueDate(dueBefore, removed.dueDay, -1);
            if (earlier) {
                if (field('rentDueDate').value === toPicker(dueBefore)) field('rentDueDate').value = toPicker(earlier.date);
                dueBefore = earlier.date;
            }
            $('history-note').textContent = 'Removed when you save. If this month is now unpaid, set Rent Status to Overdue and correct the due date.';
            field('amount').value = '';
            showHistory();
            showPaymentFields();
        });
        const receipt = document.createElement('button');
        receipt.type = 'button';
        receipt.className = 'btn-edit';
        receipt.textContent = 'Receipt';
        receipt.addEventListener('click', () => {
            try {
                downloadReceipt(editing, editing.payments.indexOf(payment));
            } catch (error) {
                console.error('Failed to create the receipt:', error);
                $('form-error').textContent = 'Could not create the receipt. Check your connection and refresh the page.';
            }
        });
        const action = document.createElement('td');
        action.className = 'nowrap';
        action.append(receipt);
        if (!linked || index === history.length - 1) action.append(remove);
        row.append(cell(monthName(payment.month) || '-'), cell(payment.date), cell(`KSh ${payment.amount.toLocaleString()}`),
            cell(payment.method), cell(payment.reference || '-'), action);
        return row;
    });
    $('history-rows').replaceChildren(...rows);
}

// Offers only the empty units, plus the tenant's own unit when editing
function listUnits(tenants) {
    // someone who has moved out keeps the unit they had
    if (editing?.movedOut) {
        field('unit').replaceChildren(new window.Option(editing.unit, editing.unit));
        return;
    }
    const taken = new Set(tenants.filter(t => t.id !== editing?.id).map(t => normalizeUnit(t.unit)));
    const units = Array.from({ length: getTotalUnits() }, (_, i) => String(i + 1).padStart(2, '0'))
        .filter(unit => !taken.has(normalizeUnit(unit)));

    // "4" and "04" are the same unit; anything else already saved is kept as it is
    let current = '';
    if (editing) {
        current = units.find(u => normalizeUnit(u) === normalizeUnit(editing.unit)) || editing.unit;
        if (!units.includes(current)) units.push(current);
    }

    field('unit').replaceChildren(new window.Option('Select a unit', ''), ...units.map(u => new window.Option(u, u)));
    field('unit').value = current;
    if (!units.length) $('form-error').textContent = 'All units are occupied.';
}

export async function openTenantForm(tenant = null) {
    const tenants = (await getAllTenants()).filter(t => !t.movedOut);
    editing = tenant;
    $('tenant-form').reset();
    $('form-error').textContent = '';
    $('form-title').textContent = tenant?.movedOut ? 'Former Tenant' : tenant ? 'Edit Tenant' : 'Add Tenant';

    const [firstName = '', ...others] = (tenant?.name || '').trim().split(/\s+/);
    const values = {
        firstName,
        lastName: others.join(' '),
        phone: tenant?.phone || '',
        secondPhone: tenant?.secondPhone || '',
        email: tenant?.email || '',
        monthlyRent: tenant ? rentOf(tenant) : RENT_PER_UNIT,
        rentDueDate: toPicker(tenant?.rentDueDate),
        status: tenant?.status || 'Overdue',
        deposit: Number(tenant?.deposit) || '',
        depositDeducted: Number(tenant?.depositDeducted) || '',
        depositNote: tenant?.depositNote || '',
        depositRefundedOn: tenant?.depositRefundedOn || '',
    };
    Object.entries(values).forEach(([name, value]) => { field(name).value = value; });
    // a tenant already saved with one name shouldn't be blocked from editing
    field('lastName').required = !tenant || others.length > 0;
    listUnits(tenants);
    history = [...(tenant?.payments || [])];
    dueBefore = tenant?.rentDueDate;
    recordAnother = false;
    credit = Number(tenant?.partPaid) || 0;
    $('history-note').textContent = '';
    showHistory();
    showRentChoice();
    showPaymentFields();
    $('deposit-fields').hidden = $('deposit-fields').disabled = !tenant?.movedOut;
    showRefund();

    document.querySelector('.main-workspace').classList.add('form-open');
    $('tenant-form-view').hidden = false;
    field('firstName').focus();
}

function showRefund() {
    const left = depositLeft({
        deposit: field('deposit').value,
        depositDeducted: field('depositDeducted').value,
        payments: history,
    });
    $('refund-note').textContent = Number(field('deposit').value)
        ? `Left to refund: KSh ${Math.max(0, left).toLocaleString()}. To use the deposit for unpaid rent, record a payment with the method "Deposit".`
        : '';
}

export function closeTenantForm() {
    document.querySelector('.main-workspace').classList.remove('form-open');
    $('tenant-form-view').hidden = true;
}

async function save() {
    const value = name => field(name).value.trim();
    const name = `${value('firstName')} ${value('lastName')}`.trim();
    const unit = value('unit');
    const monthlyRent = Number(value('monthlyRent'));
    const status = value('status');

    if (!value('firstName') || (field('lastName').required && !value('lastName')) || !value('phone') || !unit || !value('rentDueDate')) throw new Error('Fill in all the fields marked *.');
    if (!(monthlyRent > 0)) throw new Error('Monthly rent must be more than zero.');

    const tenants = await getAllTenants();
    // saving over a newer copy would lose whatever was recorded there
    if (editing && JSON.stringify(tenants.find(t => t.id === editing.id)) !== JSON.stringify(editing)) {
        throw new Error('This tenant was changed or deleted somewhere else. Go back and open it again.');
    }
    if (!editing?.movedOut && tenants.some(t => !t.movedOut && t.id !== editing?.id && normalizeUnit(t.unit) === normalizeUnit(unit))) {
        throw new Error(`Unit ${unit} is already occupied.`);
    }

    const tenant = {
        ...editing,
        name,
        unit,
        monthlyRent,
        status,
        phone: value('phone'),
        secondPhone: value('secondPhone'),
        email: value('email'),
        rentDueDate: fromPicker(value('rentDueDate')),
        payments: history,
        rentHistory: rentHistory(),
        partPaid: credit,
        deposit: Number(value('deposit')) || 0,
        depositDeducted: editing?.movedOut ? Number(value('depositDeducted')) || 0 : Number(editing?.depositDeducted) || 0,
        depositNote: editing?.movedOut ? value('depositNote') : editing?.depositNote || '',
        depositRefundedOn: (editing?.movedOut ? value('depositRefundedOn') : editing?.depositRefundedOn) || null,
    };
    if (tenant.deposit < 0 || tenant.depositDeducted < 0) throw new Error('Deposit amounts cannot be negative.');

    if (!$('payment-fields').disabled) {
        const month = value('month');
        if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Choose the month being paid for.');
        // A payment moves the due date on, unless the owner typed a different date
        const moveDate = editing && value('rentDueDate') === toPicker(dueBefore);

        // The money goes to the oldest month first, each at the rent of its time
        const amount = Number(value('amount'));
        if (!(amount > 0)) throw new Error('Enter the amount received.');
        const rents = rentsFrom(priced(moveDate ? dueBefore : tenant.rentDueDate), 24);
        const share = allocate(rents, credit, amount);
        if (!share) throw new Error('That is more than 24 months of rent. Check the amount.');
        const months = share.entries.map((entry, i) => addMonths(month, i));
        const repeated = months.find(monthAlreadyPaid);
        if (repeated && !confirm(`${monthName(repeated)} already has a payment for this tenant. Record another one?`)) return false;

        let usualDay = history.at(-1)?.dueDay;

        // One entry for each month the money reaches, so the history and statements stay accurate
        tenant.payments = [...history, ...share.entries.map((entry, i) => {
            const payment = { date: today(), month: months[i], amount: entry.amount, method: value('method'), reference: value('reference') };
            if (entry.credit) payment.credit = entry.credit;
            if (!entry.full) payment.part = true;
            // only a month paid in full moves the due date on
            const next = entry.full && moveDate && nextDueDate(tenant.rentDueDate, usualDay);
            if (next) {
                tenant.rentDueDate = next.date;
                usualDay = payment.dueDay = next.day;
            }
            return payment;
        })];
        tenant.partPaid = share.credit;

        // Paid only once nothing that has fallen due is left unpaid
        if (share.entries.some(entry => entry.full)) tenant.status = passedDueDates(tenant) ? 'Overdue' : 'Paid';
        else tenant.status = editing?.status === 'Paid' && status === 'Paid' ? 'Paid' : 'Overdue';
    }
    if (depositLeft(tenant) < 0) throw new Error('Deductions and rent paid from the deposit come to more than the deposit held.');

    if (editing) await updateTenant(editing.id, tenant);
    else await addTenant(tenant);
    return true;
}

export function setupTenantForm(afterSave) {
    onSaved = afterSave;
    field('status').addEventListener('change', showPaymentFields);
    // a different rent changes what is owed, so work the amount out again
    const repriced = () => { field('amount').value = ''; showRentChoice(); showPaymentFields(); };
    field('monthlyRent').addEventListener('input', repriced);
    field('keepOldRent').addEventListener('change', repriced);
    field('month').addEventListener('change', () => { showMonthWarning(); showSplit(); });
    field('amount').addEventListener('input', showSplit);
    field('amount').addEventListener('change', showSplit);
    field('deposit').addEventListener('input', showRefund);
    field('depositDeducted').addEventListener('input', showRefund);
    $('add-payment').addEventListener('click', () => {
        recordAnother = true;
        showPaymentFields();
    });
    $('form-back').addEventListener('click', closeTenantForm);
    $('form-cancel').addEventListener('click', closeTenantForm);

    $('tenant-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        $('form-error').textContent = '';
        $('form-save').disabled = true; // stops a double click saving twice
        try {
            if (await save()) {
                closeTenantForm();
                await onSaved();
            }
        } catch (error) {
            console.error('Failed to save tenant:', error);
            $('form-error').textContent = error.message || 'Failed to save. Please try again.';
        } finally {
            $('form-save').disabled = false;
        }
    });
}