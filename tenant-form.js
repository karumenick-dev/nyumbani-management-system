// The full-page form for adding and editing a tenant.
import { RENT_PER_UNIT, rentOf } from './ui.js';
import { today } from './reports.js';
import { getTenants, addTenant, updateTenant } from './api.js';

let editing = null; // the tenant being edited, or null when adding
let onSaved = () => {};

const $ = id => document.getElementById(id);
const field = name => $('tenant-form').elements[name];

// Dates are stored as text such as "November 30, 2026"; the date picker needs "2026-11-30"
function toPicker(text) {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-CA');
}

function fromPicker(value) {
    if (!value) return 'Pending';
    return new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// Payment details are only asked for when a tenant changes to Paid
function showPaymentFields() {
    const needed = field('status').value === 'Paid' && editing?.status !== 'Paid';
    $('payment-fields').hidden = !needed;
    $('payment-fields').disabled = !needed;
    if (needed && !field('amount').value) field('amount').value = field('monthlyRent').value;
}

export function openTenantForm(tenant = null) {
    editing = tenant;
    $('tenant-form').reset();
    $('form-error').textContent = '';
    $('form-title').textContent = tenant ? 'Edit Tenant' : 'Add Tenant';

    const [firstName = '', ...others] = (tenant?.name || '').trim().split(/\s+/);
    const values = {
        firstName,
        lastName: others.join(' '),
        phone: tenant?.phone || '',
        secondPhone: tenant?.secondPhone || '',
        email: tenant?.email || '',
        unit: tenant?.unit || '',
        monthlyRent: tenant ? rentOf(tenant) : RENT_PER_UNIT,
        rentDueDate: toPicker(tenant?.rentDueDate),
        status: tenant?.status || 'Overdue',
    };
    Object.entries(values).forEach(([name, value]) => { field(name).value = value; });
    // a tenant already saved with one name shouldn't be blocked from editing
    field('lastName').required = !tenant || others.length > 0;
    showPaymentFields();

    document.querySelector('.main-workspace').classList.add('form-open');
    $('tenant-form-view').hidden = false;
    field('firstName').focus();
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

    if (!value('firstName') || (field('lastName').required && !value('lastName')) || !value('phone') || !unit) throw new Error('Fill in all the fields marked *.');
    if (!(monthlyRent > 0)) throw new Error('Monthly rent must be more than zero.');

    const tenants = await getTenants();
    if (tenants.some(t => t.id !== editing?.id && String(t.unit).trim().toLowerCase() === unit.toLowerCase())) {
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
        // keep wording such as "Pending" if the date picker was left alone
        rentDueDate: !value('rentDueDate') && editing?.rentDueDate ? editing.rentDueDate : fromPicker(value('rentDueDate')),
        payments: editing?.payments || [],
    };

    if (status === 'Paid' && editing?.status !== 'Paid') {
        const amount = Number(value('amount'));
        if (!(amount >= monthlyRent)) throw new Error(`Enter at least KSh ${monthlyRent.toLocaleString()}. Part payments are not supported yet.`);
        tenant.payments = [...tenant.payments, { date: today(), amount, method: value('method'), reference: value('reference') }];
    }

    if (editing) await updateTenant(editing.id, tenant);
    else await addTenant(tenant);
}

export function setupTenantForm(afterSave) {
    onSaved = afterSave;
    field('status').addEventListener('change', showPaymentFields);
    $('form-back').addEventListener('click', closeTenantForm);
    $('form-cancel').addEventListener('click', closeTenantForm);

    $('tenant-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        $('form-error').textContent = '';
        $('form-save').disabled = true; // stops a double click saving twice
        try {
            await save();
            closeTenantForm();
            await onSaved();
        } catch (error) {
            console.error('Failed to save tenant:', error);
            $('form-error').textContent = error.message || 'Failed to save. Please try again.';
        } finally {
            $('form-save').disabled = false;
        }
    });
}