// Downloadable statements. Each report is built as plain data first, then written to PDF, Excel or CSV.
import { rentOf, normalizeUnit, getTotalUnits } from './ui.js';
import { monthsOwed, amountOwed, depositLeft } from './rent.js';

export const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time

const isOverdue = t => (t.status || '').toLowerCase() !== 'paid';
const isFixed = d => (d.status || '').toLowerCase() === 'fixed';
const byUnit = (a, b) => (parseInt(a.unit, 10) || 0) - (parseInt(b.unit, 10) || 0);
// "2027-01" -> "January 2027"; older payments have no month recorded
export const monthName = month => month
    ? new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : '';
const money = n => `KSh ${Number(n).toLocaleString('en-KE')}`;

export function rosterReport(tenants) {
    return {
        name: 'tenant-roster',
        title: 'Tenant Roster',
        summary: [`Occupied units: ${tenants.length} of ${getTotalUnits()}`],
        sections: [{
            title: 'Tenants',
            head: ['Unit', 'Tenant', 'Phone', 'Email', 'Monthly rent (KSh)', 'Rent due date', 'Status', 'Deposit (KSh)'],
            rows: [...tenants].sort(byUnit).map(t => [t.unit, t.name, [t.phone, t.secondPhone].filter(Boolean).join(' / '), t.email || '-', rentOf(t), t.rentDueDate, t.status, Number(t.deposit) || 0]),
        }],
    };
}

export function arrearsReport(tenants) {
    // former tenants stay in the accounts: their payments, and anything they still owe
    const named = t => t.movedOut ? `${t.name} (moved out)` : t.name;
    const overdue = tenants.filter(isOverdue).sort(byUnit);
    const payments = tenants
        .flatMap(t => (t.payments || []).map(p => ({ ...p, unit: t.unit, tenant: named(t) })))
        .sort((a, b) => a.date.localeCompare(b.date) || byUnit(a, b));
    const received = payments.reduce((sum, p) => sum + p.amount, 0);
    const deposits = tenants.filter(t => Number(t.deposit) > 0).sort(byUnit);
    return {
        name: 'rent-and-arrears',
        title: 'Rent & Arrears Statement',
        summary: [`Payments recorded: ${money(received)}`, `Outstanding arrears: ${money(overdue.reduce((sum, t) => sum + amountOwed(t), 0))}`],
        sections: [
            {
                title: 'Payments received',
                head: ['Date', 'Month paid for', 'Unit', 'Tenant', 'Amount (KSh)', 'Method', 'Reference'],
                rows: payments.map(p => [p.date, monthName(p.month), p.unit, p.tenant, p.amount, p.method, p.reference]),
            },
            {
                title: 'Arrears',
                head: ['Unit', 'Tenant', 'Phone', 'Rent due date', 'Months owed', 'Amount owed (KSh)'],
                rows: overdue.map(t => [t.unit, named(t), t.phone, t.rentDueDate, monthsOwed(t), amountOwed(t)]),
            },
            {
                title: 'Deposits',
                head: ['Unit', 'Tenant', 'Deposit (KSh)', 'Used for rent (KSh)', 'Deducted (KSh)', 'Reason', 'Balance (KSh)', 'Refunded on'],
                rows: deposits.map(t => {
                    const deducted = Number(t.depositDeducted) || 0;
                    const balance = depositLeft(t);
                    return [t.unit, named(t), Number(t.deposit), Number(t.deposit) - deducted - balance, deducted, t.depositNote || '-', balance, t.depositRefundedOn || '-'];
                }),
            },
        ],
    };
}

export function defectsReport(defects, tenants) {
    const nameFor = d => d.tenantName
        || tenants.find(t => normalizeUnit(t.unit) === normalizeUnit(d.unit))?.name
        || 'Unassigned';
    const row = d => [d.unit, nameFor(d), d.description, d.reportedDate || '-'];
    const current = defects.filter(d => !isFixed(d)).sort(byUnit);
    const fixed = defects.filter(isFixed).sort(byUnit);
    return {
        name: 'residential-defects',
        title: 'Residential Defects Statement',
        summary: [`Current defects: ${current.length}`, `Fixed defects: ${fixed.length}`],
        sections: [
            { title: 'Current defects', head: ['Unit', 'Tenant', 'Defect', 'Reported', 'Status'], rows: current.map(d => [...row(d), d.status]) },
            { title: 'Fixed (history)', head: ['Unit', 'Tenant', 'Defect', 'Reported', 'Fixed on'], rows: fixed.map(d => [...row(d), d.fixedDate || '-']) },
        ],
    };
}

// One table for the accounts: every payment, then every amount still owed.
export function arrearsCsv(report) {
    const [payments, arrears, deposits] = report.sections;
    const rows = [
        ['Record', 'Date / due date', 'Month paid for', 'Unit', 'Tenant', 'Amount (KSh)', 'Method', 'Reference', 'Months owed'],
        ...payments.rows.map(r => ['Payment', ...r, '']),
        ...arrears.rows.map(([unit, tenant, , due, months, amount]) => ['Arrears', due, '', unit, tenant, amount, '', '', months]),
        ...deposits.rows.map(([unit, tenant, amount, , , , , refunded]) => ['Deposit', refunded === '-' ? '' : refunded, '', unit, tenant, amount, '', '', '']),
    ];
    const cell = value => {
        let text = String(value ?? '');
        if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // stop spreadsheets running it as a formula
        return `"${text.replace(/"/g, '""')}"`;
    };
    return rows.map(r => r.map(cell).join(',')).join('\r\n');
}

function save(data, filename, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const fileName = (report, extension) => `${report.name}-${today()}.${extension}`;

export function downloadCsv(report) {
    // The leading mark tells Excel the file is UTF-8
    save('\uFEFF' + arrearsCsv(report), fileName(report, 'csv'), 'text/csv;charset=utf-8');
}

export function downloadPdf(report) {
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
    doc.setFontSize(18);
    doc.text(`Nyumbani: ${report.title}`, 14, 16);
    doc.setFontSize(10);
    doc.text([`Date: ${today()}`, ...report.summary], 14, 24);
    let y = 24 + (report.summary.length + 1) * 5;

    report.sections.forEach(section => {
        if (y > 175) { doc.addPage(); y = 16; }
        doc.setFontSize(12);
        doc.text(section.title, 14, y + 2);
        doc.autoTable({
            startY: y + 5,
            head: [section.head],
            body: section.rows.length ? section.rows : [[{ content: 'None recorded', colSpan: section.head.length }]],
            headStyles: { fillColor: '#b90000' },
        });
        y = doc.lastAutoTable.finalY + 8;
    });
    doc.save(fileName(report, 'pdf'));
}

export async function downloadExcel(report) {
    const book = new window.ExcelJS.Workbook();
    report.sections.forEach(section => {
        const sheet = book.addWorksheet(section.title);
        sheet.addRow(section.head).font = { bold: true };
        section.rows.forEach(r => sheet.addRow(r));
        sheet.columns.forEach((column, i) => {
            column.width = 20;
            if (section.head[i].includes('(KSh)')) column.numFmt = '#,##0.00';
        });
        const amount = section.head.findIndex(h => h.includes('(KSh)'));
        if (section.rows.length && amount >= 0) {
            const letter = sheet.getColumn(amount + 1).letter;
            const total = section.rows.reduce((sum, r) => sum + r[amount], 0);
            const row = sheet.addRow([]);
            row.getCell(1).value = 'Total';
            row.getCell(amount + 1).value = { formula: `SUM(${letter}2:${letter}${section.rows.length + 1})`, result: total };
            row.font = { bold: true };
        }
    });
    const data = await book.xlsx.writeBuffer();
    save(data, fileName(report, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

// A receipt for one saved payment. The number stays the same each time it is downloaded.
export function receiptDetails(tenant, index) {
    const payment = tenant.payments[index];
    const part = payment.part ? 'Part payment' : payment.credit ? 'Balance payment' : 'Full payment';
    return {
        number: `NYM-${tenant.id}-${index + 1}`,
        lines: [
            ['Received from', tenant.name],
            ['Unit', tenant.unit],
            ['Date received', payment.date],
            ['Rent for', monthName(payment.month) || '-'],
            ['Amount', money(payment.amount)],
            ['Payment type', part],
            ['Method', payment.method || '-'],
            ['Reference', payment.reference || '-'],
        ],
    };
}

export function downloadReceipt(tenant, index) {
    const { number, lines } = receiptDetails(tenant, index);
    const doc = new window.jspdf.jsPDF({ format: 'a5' });
    doc.setFontSize(18);
    doc.text('Nyumbani: Rent Receipt', 14, 18);
    doc.setFontSize(10);
    doc.text(`Receipt No. ${number}`, 14, 26);
    doc.autoTable({ startY: 31, body: lines, theme: 'grid', columnStyles: { 0: { fontStyle: 'bold', cellWidth: 38 } } });
    doc.text(`Issued on ${today()}`, 14, doc.lastAutoTable.finalY + 10);
    doc.save(`receipt-${number}.pdf`);
}