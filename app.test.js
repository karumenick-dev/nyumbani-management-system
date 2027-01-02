// Tests load the real index.html, main.js, ui.js and api.js in a simulated browser.
// Supabase is faked, so no real data is touched.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

let reminders, reminderError, db, requests, answers, alerts, signedIn, offline, account, config, turnstile, sentToken, resetRequest;

// main.js registers one start-up handler when imported; capture it so each test can run it on a fresh page
let start;
globalThis.document = { addEventListener: (event, handler) => { start = handler; } };
await import('./main.js');
const { nextDueDate, passedDueDates, amountOwed, allocate, depositLeft } = await import('./rent.js');
const { arrearsReport, arrearsCsv, defectsReport, receiptDetails, today } = await import('./reports.js');

beforeEach(() => {
    db = {
        tenants: [
            { id: '1', unit: '01', name: 'Asha', phone: '0700000001', rentDueDate: 'Nov 30, 2099', status: 'Paid' },
            { id: '2', unit: '02', name: 'Brian', phone: '0700000002', rentDueDate: 'Nov 30, 2099', status: 'Overdue' },
        ],
        defects: [{ id: '1', unit: '01', description: 'Leaking tap', status: 'IN PROGRESS' }],
    };
    requests = [];
    reminders = [];
    reminderError = null;
    answers = [];
    alerts = [];
    signedIn = true;
    offline = false;
    account = { totalUnits: 16 };
    config = {};
    turnstile = undefined;
    sentToken = undefined;
    resetRequest = undefined;
});

const settle = () => new Promise(resolve => setTimeout(resolve, 20));

// A stand-in for the Supabase client
function query(table) {
    let action = 'select', body, id;
    const builder = {
        select: () => builder,
        order: () => builder,
        single: () => builder,
        insert: row => { action = 'insert'; body = row; return builder; },
        update: row => { action = 'update'; body = row; return builder; },
        delete: () => { action = 'delete'; return builder; },
        eq: (column, value) => { id = String(value); return builder; },
        then(resolve) {
            if (offline) return resolve({ data: null, error: new Error('offline') });
            if (action !== 'select') requests.push({ action, table, id, body });
            if (action === 'insert') db[table].push({ ...body, id: '99' });
            if (action === 'update') db[table] = db[table].map(r => (r.id === id ? { ...r, ...body } : r));
            if (action === 'delete') db[table] = db[table].filter(r => r.id !== id);
            return resolve({ data: structuredClone(db[table]), error: null });
        },
    };
    return builder;
}

const fakeSupabase = {
    createClient: () => ({
        from: query,
        functions: { invoke: async (name, { body }) => { reminders.push({ name, ...body }); return { error: reminderError }; } },
        auth: {
            getSession: async () => ({ data: { session: signedIn ? {} : null } }),
            signInWithPassword: async ({ password, options }) => {
                sentToken = options?.captchaToken;
                if (password !== 'correct') return { error: new Error('Invalid login credentials') };
                signedIn = true;
                return { error: null };
            },
            signOut: async () => { signedIn = false; },
            resetPasswordForEmail: async (email, options) => { resetRequest = { email, ...options }; return { error: null }; },
            getUser: async () => ({ data: { user: { user_metadata: account } }, error: null }),
            updateUser: async ({ data, password }) => { Object.assign(account, data, password && { password }); return { error: null }; },
        },
    }),
};

async function startApp(hash = '') {
    const { window } = new JSDOM(html, { url: `https://app.test/${hash}` });
    // jsdom has no innerText, so map it to textContent
    Object.defineProperty(window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
    window.supabase = fakeSupabase;
    window.CONFIG = config;
    window.turnstile = turnstile;
    Object.assign(globalThis, {
        window,
        document: window.document,
        prompt: () => (answers.length ? answers.shift() : null),
        alert: message => alerts.push(message),
        confirm: () => true,
    });
    console.log = () => {};
    console.error = () => {};
    await start();
    await settle();
}

const $ = selector => document.querySelector(selector);
const text = selector => $(selector).textContent.trim();
const click = async element => { element.click(); await settle(); };
const openView = index => click(document.querySelectorAll('.nav-item')[index]);

test('shows tenants and dashboard totals', async () => {
    await startApp();
    assert.match(text('#tenant-table-body'), /Asha/);
    assert.equal(text('#total-units-count'), '2/16');
    assert.match(text('#rent-collected-value'), /25,000/);
    assert.match(text('#pending-arrears-value'), /25,000/);
    assert.equal(text('#active-defects-count'), '1 Issue');
});

test('shows an error message when the backend is unreachable', async () => {
    offline = true;
    await startApp();
    assert.match(text('#tenant-table-body'), /Failed to connect/);
});

const fill = values => Object.entries(values).forEach(([name, value]) => {
    const input = $('#tenant-form').elements[name];
    input.value = value;
    input.dispatchEvent(new window.Event('change'));
});
const newTenant = { firstName: 'Carol', lastName: 'Wanjiru', phone: '0700000003', unit: '03', rentDueDate: '2099-12-05' };

test('adds a tenant from the form, Overdue unless marked Paid', async () => {
    await startApp();
    await click($('#add-tenant-btn'));
    assert.equal($('#tenant-form-view').hidden, false);
    fill(newTenant);
    await click($('#form-save'));
    assert.equal(requests[0].body.name, 'Carol Wanjiru');
    assert.equal(requests[0].body.status, 'Overdue');
    assert.equal(requests[0].body.rentDueDate, 'December 5, 2099');
    assert.equal($('#tenant-form-view').hidden, true);
});

test('records the payment and the rent for a tenant added as Paid', async () => {
    await startApp();
    await click($('#add-tenant-btn'));
    fill({ ...newTenant, monthlyRent: '18000', status: 'Paid', reference: 'XY9' });
    await click($('#form-save'));
    assert.equal(requests[0].body.payments[0].amount, 18000);
    assert.equal(requests[0].body.payments[0].reference, 'XY9');
    assert.match(text('#rent-collected-value'), /43,000/);
});

for (const [label, changes, expected] of [
    ['a blank name', { firstName: '  ' }, /marked \*/],
    ['a payment of more than two years', { status: 'Paid', monthlyRent: '100', amount: '100000' }, /24 months/],
    ['more rent from the deposit than is held', { status: 'Paid', method: 'Deposit', deposit: '1000' }, /deposit/i],
]) {
    test(`rejects ${label} in the tenant form`, async () => {
        await startApp();
        await click($('#add-tenant-btn'));
        fill({ ...newTenant, ...changes });
        await click($('#form-save'));
        assert.match(text('#form-error'), expected);
        assert.equal(requests.length, 0);
        assert.equal($('#tenant-form-view').hidden, false);
    });
}

test('editing fills in the form and saves the changes', async () => {
    await startApp();
    await click($('.btn-edit'));
    assert.equal(text('#form-title'), 'Edit Tenant');
    assert.equal($('#tenant-form').elements.firstName.value, 'Asha');
    assert.equal($('#tenant-form').elements.rentDueDate.value, '2099-11-30');
    fill({ lastName: 'Otieno', unit: '05' });
    await click($('#form-save'));
    assert.equal(requests[0].body.name, 'Asha Otieno');
    assert.equal(requests[0].body.unit, '05');
});

test('Back closes the form without saving', async () => {
    await startApp();
    await click($('#add-tenant-btn'));
    await click($('#form-back'));
    assert.equal($('#tenant-form-view').hidden, true);
    assert.equal(requests.length, 0);
});

test('Move out keeps the record and payments, and frees the unit', async () => {
    db.tenants[0].payments = [{ date: '2026-01-02', month: '2026-01', amount: 25000, method: 'Cash' }];
    await startApp();
    await click($('.btn-delete'));
    assert.equal(db.tenants.length, 2);
    assert.ok(db.tenants[0].movedOut);
    assert.doesNotMatch(text('#tenant-table-body'), /Asha/);
    assert.equal(text('#former-toggle'), 'Former tenants (1)');

    const statement = arrearsReport(db.tenants);
    assert.equal(statement.sections[0].rows[0][3], 'Asha (moved out)');

    await click($('#add-tenant-btn'));
    assert.ok(unitChoices().includes('01'));
    await click($('#form-back'));

    await click($('#former-toggle'));
    assert.match(text('#tenant-table-body'), /Asha/);
    await click($('.btn-restore'));
    assert.equal(db.tenants[0].movedOut, null);
    assert.match(text('#tenant-table-body'), /Asha/);
});

test('a former tenant stops being charged, can still pay what they owe, and can be deleted for good', async () => {
    Object.assign(db.tenants[1], { rentDueDate: 'January 5, 2020', movedOut: '2020-02-20', status: 'Overdue' });
    await startApp();
    assert.match(text('#pending-arrears-value'), /KSH 0/);
    await click($('#former-toggle'));
    assert.match(text('#tenant-table-body'), /KSh 50,000/); // January and February 2020 only

    await click($('.btn-edit'));
    assert.equal(text('#form-title'), 'Former Tenant');
    fill({ status: 'Paid', amount: '50000' });
    await click($('#form-save'));
    assert.equal(db.tenants[1].payments.length, 2);
    assert.equal(db.tenants[1].movedOut, '2020-02-20');
    assert.match(text('#tenant-table-body'), /Nothing/);

    await click($('.btn-delete'));
    assert.deepEqual(db.tenants.map(t => t.name), ['Asha']);
});

// Brian owes the 1st of each of the last three months or so; his rent is then raised
async function raiseRent(keep) {
    const now = new Date();
    db.tenants[1].rentDueDate = new Date(now.getFullYear(), now.getMonth() - 2, 1)
        .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    db.tenants[1].monthlyRent = 25000;
    const months = passedDueDates(db.tenants[1]);
    await startApp();
    await openView(1);
    await click($('.btn-edit'));
    fill({ monthlyRent: '30000' });
    $('[name="monthlyRent"]').dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal($('#keep-rent').hidden, false);
    if (!keep) $('[name="keepOldRent"]').checked = false;
    await click($('#form-save'));
    return months;
}

test('raising the rent leaves unpaid months at the old price', async () => {
    const months = await raiseRent(true);
    assert.equal(text('#pending-arrears-value'), `KSH ${(months * 25000).toLocaleString()}`);
    assert.equal(db.tenants[1].rentHistory[0].rent, 25000);
    assert.equal(amountOwed({ ...db.tenants[1], status: 'Overdue', rentDueDate: 'January 1, 2099' }), 30000);
});

test('unticking the box treats the old rent as a mistake', async () => {
    const months = await raiseRent(false);
    assert.equal(text('#pending-arrears-value'), `KSH ${(months * 30000).toLocaleString()}`);
});

test('a payment across a rent change charges each month its own rent', async () => {
    Object.assign(db.tenants[1], { rentDueDate: 'November 5, 2099', monthlyRent: 30000, rentHistory: [{ before: '2099-12-01', rent: 25000 }] });
    await startApp();
    await openView(1);
    await click($('.btn-edit'));
    fill({ status: 'Paid', month: '2099-11', amount: '55000' });
    await click($('#form-save'));
    assert.deepEqual(db.tenants[1].payments.map(p => p.amount), [25000, 30000]);
});

test('Edit under Rent & Arrears opens the tenant form and records the payment', async () => {
    await startApp();
    await openView(1);
    assert.doesNotMatch(text('#tenant-table-body'), /Asha/);
    await click($('.btn-edit'));
    assert.equal(text('#form-title'), 'Edit Tenant');
    fill({ status: 'Paid', reference: 'ABC123' });
    await click($('#form-save'));
    assert.equal(db.tenants[1].status, 'Paid');
    assert.equal(db.tenants[1].payments[0].reference, 'ABC123');
    // still on Rent & Arrears, and Brian no longer owes anything
    assert.equal(text('.page-title'), 'Rent & Arrears');
    assert.doesNotMatch(text('#tenant-table-body'), /Brian/);
    assert.equal($('#add-tenant-btn').style.display, 'none');
});

const fillDefect = values => Object.entries(values).forEach(([name, value]) => {
    const input = $('#defect-form').elements[name];
    input.value = value;
    input.dispatchEvent(new window.Event('change'));
});

test('marking a defect Fixed on the form removes it from the list but keeps the record', async () => {
    await startApp();
    await openView(2);
    await click($('.btn-edit'));
    assert.equal(text('#defect-title'), 'Edit Defect');
    assert.equal($('#defect-form').elements.tenant.value, 'Asha');
    fillDefect({ status: 'FIXED' });
    await click($('#defect-save'));
    assert.equal(db.defects[0].description, 'Leaking tap');
    assert.equal(db.defects[0].tenantName, 'Asha');
    assert.match(db.defects[0].fixedDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(text('#tenant-table-body'), /No active defects/);
});

test('adds and deletes a defect', async () => {
    await startApp();
    await openView(2);
    await click($('#add-defect-btn'));
    fillDefect({ unit: '02', description: 'Broken window' });
    assert.equal($('#defect-form').elements.tenant.value, 'Brian');
    await click($('#defect-save'));
    assert.equal(requests[0].body.status, 'Pending');
    assert.equal($('#defect-form-view').hidden, true);
    assert.match(text('#tenant-table-body'), /Broken window/);
    await click($('.btn-delete'));
    assert.equal(db.defects.length, 1);
});

test('a defect needs a unit and a description', async () => {
    await startApp();
    await openView(2);
    await click($('#add-defect-btn'));
    fillDefect({ unit: '02', description: '   ' });
    await click($('#defect-save'));
    assert.match(text('#defect-error'), /marked \*/);
    assert.equal(requests.length, 0);
});

test('tenant names are shown as text, not run as HTML', async () => {
    db.tenants[0].name = '<img src=x onerror=alert(1)>';
    await startApp();
    assert.equal($('#tenant-table-body img'), null);
});
test('the accounts statement lists payments and arrears', () => {
    db.tenants[0].payments = [{ date: '2026-12-01', amount: 25000, method: 'Bank', reference: '=1+1' }];
    const report = arrearsReport(db.tenants);
    assert.equal(report.sections[0].rows.length, 1);
    assert.equal(report.sections[1].rows.length, 1);
    const csv = arrearsCsv(report);
    assert.match(csv, /"Payment","2026-12-01","","01","Asha","25000","Bank","'=1\+1"/);
    assert.match(csv, /"Arrears","Nov 30, 2099","","02","Brian","25000"/);
});

test('the defects statement keeps the history of fixed defects', () => {
    db.defects.push({ id: '2', unit: '02', description: 'Broken lock', status: 'FIXED', fixedDate: '2026-12-20' });
    const [current, fixed] = defectsReport(db.defects, db.tenants).sections;
    assert.equal(current.rows.length, 1);
    assert.equal(fixed.rows[0][2], 'Broken lock');
});

test('Excel and CSV buttons appear only under Rent & Arrears', async () => {
    await startApp();
    assert.equal($('#download-csv').hidden, true);
    await openView(1);
    assert.equal($('#download-csv').hidden, false);
    await openView(2);
    assert.equal($('#download-excel').hidden, true);
});
test('a visitor who is not signed in sees only the login form', async () => {
    signedIn = false;
    await startApp();
    assert.equal($('.app-container').hidden, true);
    assert.equal($('#login-screen').hidden, false);
    assert.doesNotMatch(document.body.textContent, /Asha/);
});

test('signing in shows the data and signing out clears it', async () => {
    signedIn = false;
    await startApp();
    $('#login-email').value = 'owner@example.com';
    $('#login-password').value = 'wrong';
    await click($('#login-form button'));
    assert.match(text('#login-error'), /Invalid login/);
    $('#login-email').value = 'owner@example.com';
    $('#login-password').value = 'correct';
    await click($('#login-form button'));
    assert.match(text('#tenant-table-body'), /Asha/);
    await click($('#sign-out-btn'));
    assert.equal($('.app-container').hidden, true);
    assert.equal(text('#tenant-table-body'), '');
});
const paidTenant = () => {
    db.tenants[0].payments = [
        { date: '2026-12-01', month: '2026-12', amount: 25000, method: 'Cash', reference: '' },
        { date: '2026-12-02', month: '2026-12', amount: 25000, method: 'Bank', reference: 'B1' },
    ];
};

test('a wrong payment can be removed from the history', async () => {
    paidTenant();
    await startApp();
    await click($('.btn-edit'));
    assert.equal(document.querySelectorAll('#history-rows tr').length, 2);
    await click($('#history-rows .btn-delete'));
    assert.equal(requests.length, 0); // nothing changes until Save
    await click($('#form-save'));
    assert.deepEqual(db.tenants[0].payments.map(p => p.method), ['Bank']);
});

test('records another month for a tenant who is already Paid', async () => {
    paidTenant();
    await startApp();
    await click($('.btn-edit'));
    assert.equal($('#payment-fields').hidden, true);
    await click($('#add-payment'));
    fill({ month: '2027-01' });
    assert.equal(text('#month-warning'), '');
    await click($('#form-save'));
    assert.equal(db.tenants[0].payments.length, 3);
    assert.equal(db.tenants[0].payments[2].month, '2027-01');
});

test('warns before recording a month that is already paid', async () => {
    paidTenant();
    await startApp();
    await click($('.btn-edit'));
    await click($('#add-payment'));
    fill({ month: '2026-12' });
    assert.match(text('#month-warning'), /December 2026 already has a payment/);
    globalThis.confirm = () => false;
    await click($('#form-save'));
    assert.equal(requests.length, 0);
    assert.equal($('#tenant-form-view').hidden, false);
    globalThis.confirm = () => true;
    await click($('#form-save'));
    assert.equal(db.tenants[0].payments.length, 3);
});
const unitChoices = () => [...$('#tenant-form').elements.unit.options].map(o => o.value).filter(Boolean);

test('only empty units are offered for a new tenant', async () => {
    await startApp();
    await click($('#add-tenant-btn'));
    assert.equal(unitChoices().length, 14);
    assert.deepEqual(unitChoices().slice(0, 2), ['03', '04']);
});

test('a tenant keeps their own unit in the list, written in two digits', async () => {
    db.tenants[0].unit = '4';
    await startApp();
    await click([...document.querySelectorAll('.btn-edit')].find(b => b.dataset.id === '1'));
    const unit = $('#tenant-form').elements.unit;
    assert.ok(unitChoices().includes(unit.value));
    assert.equal(unit.value, '04');
});

test('will not save a unit that was taken while the form was open', async () => {
    await startApp();
    await click($('#add-tenant-btn'));
    fill(newTenant);
    db.tenants.push({ id: '7', unit: '03', name: 'Dan K', status: 'Paid' });
    await click($('#form-save'));
    assert.match(text('#form-error'), /already occupied/);
    assert.equal(requests.length, 0);
});
const saveUnits = async count => {
    $('#units-input').value = count;
    await click($('#units-form button[type=submit]'));
};

test('a new owner is asked for the number of units before seeing the dashboard', async () => {
    account = {};
    await startApp();
    assert.equal($('#units-screen').hidden, false);
    assert.equal($('.app-container').hidden, true);
    await saveUnits('30');
    assert.equal(account.totalUnits, 30);
    assert.equal($('.app-container').hidden, false);
    assert.equal(text('#total-units-count'), '2/30');
    await click($('#add-tenant-btn'));
    assert.equal(unitChoices().length, 28);
    assert.equal(unitChoices().at(-1), '30');
});

test('the number of units can be changed, but not below the units in use', async () => {
    await startApp();
    assert.equal($('#units-screen').hidden, true);
    await click($('#change-units'));
    assert.equal($('#units-input').value, '16');
    await saveUnits('1');
    assert.match(text('#units-error'), /2 or more/);
    assert.equal(account.totalUnits, 16);
    await saveUnits('120');
    assert.equal(text('#total-units-count'), '2/120');
});

test('the theme button switches between light and dark and remembers the choice', async () => {
    const script = readFileSync(new URL('./theme.js', import.meta.url), 'utf8');
    const { window } = new JSDOM(html, { url: 'https://app.test/', runScripts: 'outside-only' });
    window.eval(script);
    await new Promise(resolve => window.document.addEventListener('DOMContentLoaded', resolve));
    const button = window.document.getElementById('theme-btn');
    assert.equal(window.document.documentElement.dataset.theme, 'light');
    button.click();
    assert.equal(window.document.documentElement.dataset.theme, 'dark');
    assert.equal(window.localStorage.getItem('theme'), 'dark');
    assert.equal(button.textContent, 'Light mode');
    window.resetTheme();
    assert.equal(window.document.documentElement.dataset.theme, 'light');
    assert.equal(window.localStorage.getItem('theme'), null);
});
test('sign-in waits for the CAPTCHA and sends its token', async () => {
    signedIn = false;
    config = { TURNSTILE_SITE_KEY: 'test-site-key' };
    let widget, resets = 0;
    turnstile = { render: (box, options) => { widget = options; return 'w'; }, reset: () => { resets++; } };
    await startApp();
    const submit = async () => {
        $('#login-email').value = 'owner@example.com';
        $('#login-password').value = 'correct';
        await click($('#login-form button[type="submit"]'));
    };

    await submit();
    assert.match(text('#login-error'), /CAPTCHA/);
    assert.equal(signedIn, false);

    widget.callback('token-123');
    await submit();
    assert.equal(sentToken, 'token-123');
    assert.equal(signedIn, true);
    assert.equal(resets, 1);
});
test('a Paid tenant becomes Overdue once the due date has passed', async () => {
    db.tenants[0].rentDueDate = 'January 5, 2020';
    await startApp();
    assert.match(text('#rent-collected-value'), /KSH 0/);
    // Asha now owes every month since 2020, and Brian owes one
    const owed = (passedDueDates(db.tenants[0]) + 1) * 25000;
    assert.equal(text('#pending-arrears-value'), `KSH ${owed.toLocaleString()}`);
});

test('recording a payment moves the due date on one month', async () => {
    db.tenants[1].rentDueDate = 'January 31, 2099';
    await startApp();
    await openView(1);
    await click($('.btn-edit'));
    fill({ status: 'Paid' });
    await click($('#form-save'));
    assert.equal(db.tenants[1].rentDueDate, 'February 28, 2099');
    assert.equal(db.tenants[1].payments[0].dueDay, 31);
    assert.equal(nextDueDate('February 28, 2099', 31).date, 'March 31, 2099');
    assert.equal(nextDueDate('December 15, 2099').date, 'January 15, 2100');
});

test('Forgot password asks for an email, then sends a link back to the app', async () => {
    signedIn = false;
    await startApp();
    await click($('#forgot-password'));
    assert.equal(resetRequest, undefined);
    $('#login-email').value = 'owner@example.com';
    await click($('#forgot-password'));
    assert.equal(resetRequest.email, 'owner@example.com');
    assert.equal(resetRequest.redirectTo, 'https://app.test/');
});

test('the reset link opens the new password screen and saves the password', async () => {
    await startApp('#access_token=x&type=recovery');
    assert.equal($('#password-screen').hidden, false);
    assert.equal($('.app-container').hidden, true);
    $('#new-password').value = 'a-new-password';
    $('#confirm-password').value = 'a-new-password';
    await click($('#password-form button[type="submit"]'));
    assert.equal(account.password, 'a-new-password');
    assert.equal($('.app-container').hidden, false);
});
// A date on the 1st, this many months before the current month (so it has always passed by the 2nd)
const monthsAgo = count => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() - count, 1)
        .toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

test('arrears count every month missed', async () => {
    db.tenants[1].rentDueDate = monthsAgo(3);
    const months = passedDueDates(db.tenants[1]);
    assert.ok(months >= 3);
    await startApp();
    assert.equal(text('#pending-arrears-value'), `KSH ${(months * 25000).toLocaleString()}`);
    assert.match(text('#tenant-table-body'), new RegExp(`${months} months`));
    const arrears = arrearsReport(db.tenants).sections[1].rows[0];
    assert.deepEqual(arrears.slice(4), [months, months * 25000]);
});

test('paying several months at once records each month and moves the due date', async () => {
    db.tenants[1].rentDueDate = 'November 5, 2099';
    await startApp();
    await openView(1);
    await click($('.btn-edit'));
    fill({ status: 'Paid', month: '2099-11', amount: '75000' });
    await click($('#form-save'));
    assert.deepEqual(db.tenants[1].payments.map(p => [p.month, p.amount]), [['2099-11', 25000], ['2099-12', 25000], ['2100-01', 25000]]);
    assert.equal(db.tenants[1].rentDueDate, 'February 5, 2100');
});
test('a tenant cannot be saved without a due date, or they would never become Overdue', async () => {
    await startApp();
    await click($('#add-tenant-btn'));
    fill({ ...newTenant, rentDueDate: '' });
    await click($('#form-save'));
    assert.equal(requests.length, 0);
    assert.match(text('#form-error'), /marked \*/);
});

test('removing a payment moves the due date back again', async () => {
    db.tenants[0].rentDueDate = 'February 28, 2099';
    db.tenants[0].payments = [{ date: '2099-01-30', month: '2099-01', amount: 25000, method: 'Cash', reference: '', dueDay: 31 }];
    await startApp();
    await click($('.btn-edit'));
    await click($('#history-rows .btn-delete'));
    await click($('#form-save'));
    assert.equal(db.tenants[0].rentDueDate, 'January 31, 2099');
    assert.equal(db.tenants[0].payments.length, 0);
});

test('an old form cannot overwrite a payment recorded somewhere else', async () => {
    await startApp();
    await click($('.btn-edit'));
    db.tenants[0].payments = [{ date: '2099-01-01', month: '2099-01', amount: 25000, method: 'Cash' }];
    await click($('#form-save'));
    assert.match(text('#form-error'), /somewhere else/);
    assert.equal(requests.length, 0);
    assert.equal(db.tenants[0].payments.length, 1);
});

test('several months of a rent with cents can be paid at once', async () => {
    await startApp();
    await openView(1);
    await click($('.btn-edit'));
    fill({ monthlyRent: '1000.28', status: 'Paid', amount: '3000.84' });
    await click($('#form-save'));
    assert.equal(db.tenants[1].payments.length, 3);
});
test('demo mode only switches on with ?demo, and keeps changes in memory', async () => {
    const script = readFileSync(new URL('./demo.js', import.meta.url), 'utf8');
    const load = url => {
        const { window } = new JSDOM(html, { url, runScripts: 'outside-only' });
        window.structuredClone = structuredClone;
        window.CONFIG = { SUPABASE_URL: 'real' };
        window.eval(script);
        return window;
    };
    assert.equal(load('https://app.test/').CONFIG.SUPABASE_URL, 'real');

    const demo = load('https://app.test/?demo');
    assert.equal(demo.CONFIG.SUPABASE_URL, '');
    const client = demo.supabase.createClient();
    const tenants = async () => (await client.from('tenants').select('*').order('id')).data;
    assert.equal((await tenants()).length, 9);
    await client.from('tenants').update({ name: 'Changed' }).eq('id', 1).select().single();
    await client.from('tenants').delete().eq('id', 2);
    await client.from('tenants').insert({ name: 'New', unit: '09' });
    assert.deepEqual((await tenants()).map(t => t.name).filter(n => ['Changed', 'New', 'Baraka Mwangi'].includes(n)), ['Changed', 'New']);
});
// Brian owes from 5 November 2099, at KSh 25,000 a month
async function payBrian(amount, extra = {}) {
    await openView(0);
    await click(document.querySelectorAll('.btn-edit')[1]);
    await click($('#add-payment'));
    fill({ month: '', ...extra });
    fill({ amount });
    if (!$('#tenant-form').elements.month.value) fill({ month: '2099-11' });
}

test('a part payment leaves the balance owed, and the balance completes the month', async () => {
    db.tenants[1].rentDueDate = 'November 5, 2099';
    await startApp();
    await payBrian('15000');
    assert.match(text('#split-note'), /Part payment: KSh 15,000 goes towards November 2099/);
    await click($('#form-save'));
    let brian = db.tenants[1];
    assert.deepEqual([brian.status, brian.partPaid, brian.rentDueDate], ['Overdue', 15000, 'November 5, 2099']);
    assert.equal(text('#pending-arrears-value'), 'KSH 10,000');
    assert.equal(text('#rent-collected-value'), 'KSH 40,000');
    assert.match(text('#tenant-table-body'), /part paid/);

    await click(document.querySelectorAll('.btn-edit')[1]);
    await click($('#add-payment'));
    assert.equal($('#tenant-form').elements.amount.value, '10000');
    assert.equal($('#tenant-form').elements.month.value, '2099-11');
    assert.equal(text('#month-warning'), '');
    await click($('#form-save'));
    brian = db.tenants[1];
    assert.deepEqual([brian.status, brian.partPaid, brian.rentDueDate], ['Paid', 0, 'December 5, 2099']);
    assert.deepEqual(brian.payments.map(p => [p.month, p.amount]), [['2099-11', 15000], ['2099-11', 10000]]);
    assert.equal(receiptDetails(brian, 0).lines[5][1], 'Part payment');
    assert.equal(receiptDetails(brian, 1).lines[5][1], 'Balance payment');
    assert.equal(receiptDetails(brian, 1).number, 'NYM-2-2');
});

test('money over a month is carried to the next, and removing it puts everything back', async () => {
    db.tenants[1].rentDueDate = 'November 5, 2099';
    await startApp();
    await payBrian('40000');
    await click($('#form-save'));
    assert.deepEqual(db.tenants[1].payments.map(p => [p.month, p.amount]), [['2099-11', 25000], ['2099-12', 15000]]);
    assert.deepEqual([db.tenants[1].status, db.tenants[1].partPaid, db.tenants[1].rentDueDate], ['Paid', 15000, 'December 5, 2099']);

    await click(document.querySelectorAll('.btn-edit')[1]);
    assert.equal(document.querySelectorAll('#history-rows .btn-delete').length, 1); // newest only
    await click($('#history-rows .btn-delete'));
    assert.equal(document.querySelectorAll('#history-rows .btn-delete').length, 1);
    await click($('#history-rows .btn-delete'));
    await click($('#form-save'));
    assert.deepEqual([db.tenants[1].partPaid, db.tenants[1].rentDueDate, db.tenants[1].payments.length], [0, 'November 5, 2099', 0]);
});

test('a part payment on a tenant months behind comes off the total owed', async () => {
    db.tenants[1].rentDueDate = monthsAgo(3);
    const months = passedDueDates(db.tenants[1]);
    await startApp();
    await payBrian('30000');
    await click($('#form-save'));
    assert.equal(text('#pending-arrears-value'), `KSH ${(months * 25000 - 30000).toLocaleString()}`);
    assert.equal(db.tenants[1].status, 'Overdue');
});

test('shares out money in cents without losing any', () => {
    assert.deepEqual(allocate([1000.28, 1000.28], 0.08, 1000.3), {
        entries: [{ amount: 1000.2, credit: 0.08, full: true }, { amount: 0.1, credit: 0, full: false }],
        credit: 0.1,
    });
    assert.equal(allocate([100], 0, 101), null);
});

test('a deposit can pay rent on moving out, and the rest is settled', async () => {
    Object.assign(db.tenants[1], { rentDueDate: 'January 5, 2020', movedOut: '2020-01-20', status: 'Overdue', deposit: 40000 });
    await startApp();
    await click($('#former-toggle'));
    assert.match(text('#tenant-table-body'), /KSh 40,000 to settle/);
    await click($('.btn-edit'));
    assert.equal($('#deposit-fields').hidden, false);
    await click($('#add-payment'));
    fill({ method: 'Deposit', amount: '25000' });
    fill({ depositDeducted: '5000', depositNote: 'Broken window', depositRefundedOn: '2020-01-25' });
    await click($('#form-save'));
    const brian = db.tenants[1];
    assert.equal(depositLeft(brian), 10000);
    assert.match(text('#tenant-table-body'), /Settled/);
    assert.deepEqual(arrearsReport(db.tenants).sections[2].rows[0].slice(2), [40000, 25000, 5000, 'Broken window', 10000, '2020-01-25']);
    assert.match(arrearsCsv(arrearsReport(db.tenants)), /"Deposit","2020-01-25"/);
});

test('deposit settlement is only shown once a tenant has moved out', async () => {
    await startApp();
    await click($('.btn-edit'));
    assert.equal($('#deposit-fields').hidden, true);
    fill({ deposit: '25000' });
    await click($('#form-save'));
    assert.equal(db.tenants[0].deposit, 25000);
    assert.equal(db.tenants[0].depositRefundedOn, null);
});

test('an SMS reminder is shown first, then sent for an overdue tenant only', async () => {
    db.tenants[1].rentDueDate = monthsAgo(1);
    await startApp();
    assert.equal(document.querySelectorAll('.btn-remind').length, 1);
    globalThis.confirm = () => false;
    await click($('.btn-remind'));
    assert.equal(reminders.length, 0);
    let shown;
    globalThis.confirm = message => { shown = message; return true; };
    await click($('.btn-remind'));
    assert.equal(reminders[0].name, 'send-reminder');
    assert.equal(reminders[0].tenantId, '2');
    assert.match(reminders[0].message, /^Hello Brian, your rent for unit 02 is overdue\. Amount due: KSh /);
    assert.match(shown, /0700000002/);
    assert.match(alerts.at(-1), /SMS sent to Brian/);
});

test('a reminder that fails explains why and can be retried', async () => {
    reminderError = { context: { status: 404 } };
    await startApp();
    await click($('.btn-remind'));
    assert.match(alerts.at(-1), /not set up yet/);
    assert.equal($('.btn-remind').disabled, false);
});

test('a tenant reminded today cannot be sent another', async () => {
    db.tenants[1].lastReminder = today();
    await startApp();
    assert.equal($('.btn-remind').disabled, true);
});