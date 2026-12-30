// Tests load the real index.html, main.js, ui.js and api.js in a simulated browser.
// The network is faked, so the live MockAPI data is never touched.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

let db, requests, answers, alerts;

// main.js registers one start-up handler when imported; capture it so each test can run it on a fresh page
let start;
globalThis.document = { addEventListener: (event, handler) => { start = handler; } };
await import('./main.js');
const { arrearsReport, arrearsCsv, defectsReport } = await import('./reports.js');

beforeEach(() => {
    db = {
        tenants: [
            { id: '1', unit: '01', name: 'Asha', phone: '0700000001', rentDueDate: 'Nov 30, 2026', status: 'Paid' },
            { id: '2', unit: '02', name: 'Brian', phone: '0700000002', rentDueDate: 'Nov 30, 2026', status: 'Overdue' },
        ],
        defects: [{ id: '1', unit: '01', description: 'Leaking tap', status: 'IN PROGRESS' }],
    };
    requests = [];
    answers = [];
    alerts = [];
});

const settle = () => new Promise(resolve => setTimeout(resolve, 20));

async function fakeFetch(url, options = {}) {
    const [resource, id] = new URL(url).pathname.split('/').slice(3);
    const method = options.method || 'GET';
    const body = options.body && JSON.parse(options.body);
    if (method !== 'GET') requests.push({ method, resource, id, body });
    if (method === 'POST') db[resource].push({ ...body, id: '99' });
    if (method === 'PUT') db[resource] = db[resource].map(r => (r.id === id ? { ...body, id } : r));
    if (method === 'DELETE') db[resource] = db[resource].filter(r => r.id !== id);
    return { ok: true, status: 200, json: async () => structuredClone(db[resource]) };
}

async function startApp(fetchImpl = fakeFetch) {
    const { window } = new JSDOM(html);
    // jsdom has no innerText, so map it to textContent
    Object.defineProperty(window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
    Object.assign(globalThis, {
        window,
        document: window.document,
        fetch: fetchImpl,
        prompt: () => (answers.length ? answers.shift() : null),
        alert: message => alerts.push(message),
        confirm: () => true,
    });
    console.log = () => {};
    console.error = () => {};
    await start();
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
    await startApp(async () => { throw new Error('offline'); });
    assert.match(text('#tenant-table-body'), /Failed to connect/);
});

test('cancelling the status prompt saves a new tenant as Overdue', async () => {
    await startApp();
    answers = ['03', 'Carol', '0700000003', 'Dec 5, 2026', null];
    await click($('#add-tenant-btn'));
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].body.status, 'Overdue');
});

test('will not add a tenant to an occupied unit', async () => {
    await startApp();
    answers = ['01'];
    await click($('#add-tenant-btn'));
    assert.match(alerts[0], /already occupied/);
    assert.equal(requests.length, 0);
});

for (const [label, input, expected] of [
    ['a blank name', ['', '070', '01', 'x', 'Paid'], /required/],
    ['an unknown status', ['Asha', '070', '01', 'x', 'banana'], /Paid or Overdue/],
    ['a unit already taken', ['Asha', '070', '02', 'x', 'Paid'], /already occupied/],
]) {
    test(`rejects ${label} when editing a tenant`, async () => {
        await startApp();
        answers = [...input];
        await click($('.btn-edit'));
        assert.match(alerts[0], expected);
        assert.equal(requests.length, 0);
    });
}

test('saves a valid tenant edit', async () => {
    await startApp();
    answers = ['Asha W', '0711', '05', 'Dec 1, 2026', 'Overdue'];
    await click($('.btn-edit'));
    assert.equal(requests[0].body.name, 'Asha W');
    assert.equal(requests[0].body.unit, '05');
});

test('deletes a tenant', async () => {
    await startApp();
    await click($('.btn-delete'));
    assert.deepEqual(db.tenants.map(t => t.name), ['Brian']);
});

test('Rent & Arrears lists overdue tenants and stays correct after an edit', async () => {
    await startApp();
    await openView(1);
    assert.doesNotMatch(text('#tenant-table-body'), /Asha/);
    answers = ['paid', '25,000', 'M-Pesa', 'ABC123'];
    await click($('.btn-edit'));
    assert.equal(db.tenants[1].status, 'Paid');
    assert.equal(db.tenants[1].payments[0].reference, 'ABC123');
    assert.doesNotMatch(text('#tenant-table-body'), /Brian/);
    assert.equal($('#add-tenant-btn').style.display, 'none');
});

test('updating a defect keeps its unit and description', async () => {
    await startApp();
    await openView(2);
    answers = ['fixed'];
    await click($('.btn-edit'));
    const { fixedDate, ...saved } = db.defects[0];
    assert.deepEqual(saved, { id: '1', unit: '01', description: 'Leaking tap', status: 'FIXED', tenantName: 'Asha' });
    assert.match(fixedDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(text('#tenant-table-body'), /No active defects/);
});

test('adds and deletes a defect', async () => {
    await startApp();
    await openView(2);
    answers = ['02', 'Broken window'];
    await click($('#add-defect-btn'));
    assert.match(text('#tenant-table-body'), /Broken window/);
    await click($('.btn-delete'));
    assert.equal(db.defects.length, 1);
});

test('tenant names are shown as text, not run as HTML', async () => {
    db.tenants[0].name = '<img src=x onerror=alert(1)>';
    await startApp();
    assert.equal($('#tenant-table-body img'), null);
});
test('cancelling the payment details leaves the tenant Overdue', async () => {
    await startApp();
    await openView(1);
    answers = ['Paid', null];
    await click($('.btn-edit'));
    assert.equal(requests.length, 0);
});

test('a part payment is not accepted as Paid', async () => {
    await startApp();
    await openView(1);
    answers = ['Paid', '1000'];
    await click($('.btn-edit'));
    assert.match(alerts[0], /Part payments/);
    assert.equal(requests.length, 0);
});

test('the accounts statement lists payments and arrears', () => {
    db.tenants[0].payments = [{ date: '2026-12-01', amount: 25000, method: 'Bank', reference: '=1+1' }];
    const report = arrearsReport(db.tenants);
    assert.equal(report.sections[0].rows.length, 1);
    assert.equal(report.sections[1].rows.length, 1);
    const csv = arrearsCsv(report);
    assert.match(csv, /"Payment","2026-12-01","01","Asha","25000","Bank","'=1\+1"/);
    assert.match(csv, /"Arrears","Nov 30, 2026","02","Brian","25000"/);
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