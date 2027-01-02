import { monthsOwed, amountOwed, depositLeft } from './rent.js';
import { today } from './reports.js';

export const RENT_PER_UNIT = 25000; // used when a tenant has no rent of their own

// Set from the owner's account after signing in
let totalUnits = 16;
export const getTotalUnits = () => totalUnits;
export const setTotalUnits = count => { totalUnits = count; };
export const rentOf = tenant => Number(tenant.monthlyRent) || RENT_PER_UNIT;
const totalRent = tenants => tenants.reduce((sum, t) => sum + rentOf(t), 0);

export function renderTenantTable(tenants) {
    tenants.sort((a, b) => parseInt(a.unit, 10) - parseInt(b.unit, 10));
    const addTenantBtn = document.getElementById('add-tenant-btn');
    const addDefectBtn = document.getElementById('add-defect-btn');
    if (addTenantBtn) addTenantBtn.style.display = 'inline-block';
    if (addDefectBtn) addDefectBtn.style.display = 'none';

    const tableContainer = document.querySelector('.tenant-table');
    if (tableContainer) {
        const thead = tableContainer.querySelector('thead');
        if (thead) {
            thead.innerHTML = `
                <tr>
                    <th>Unit Number</th>
                    <th>Tenant Name</th>
                    <th>Contact Details</th>
                    <th>Rent Due Date</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            `;
        }
    }

    const tableBody = document.getElementById('tenant-table-body');
    if (!tableBody) return;

    tableBody.innerHTML = '';

    if (!tenants || tenants.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="6" style="text-align: center; padding: 2rem; color: var(--text-muted);">
                    No tenants to show.
                </td>
            </tr>
        `;
        return;
    }

    tenants.forEach(tenant => {
        const row = document.createElement('tr');
        const statusClass = tenant.status && tenant.status.toLowerCase() === 'paid' ? 'paid' : 'overdue';

        const months = monthsOwed(tenant);
        const behind = (months > 1 ? ` · ${months} months` : '') + (Number(tenant.partPaid) > 0 ? ' · part paid' : '');

        const reminded = tenant.lastReminder === today();
        const remind = statusClass === 'overdue'
            ? `<button class="btn-edit btn-remind" data-id="${tenant.id}"${reminded ? ' disabled' : ''}>${reminded ? 'Reminded' : 'Send SMS'}</button>`
            : '';

        row.innerHTML = `
            <td>${escapeHTML(tenant.unit)}</td>
            <td class="nowrap">${escapeHTML(tenant.name)}</td>
            <td>${escapeHTML(tenant.phone)}</td>
            <td class="nowrap">${escapeHTML(tenant.rentDueDate)}</td>
            <td><span class="status-badge ${statusClass}">${escapeHTML(tenant.status)}${behind}</span></td>
            <td>
                <button class="btn-edit" data-id="${tenant.id}">Edit</button>
                ${remind}
                <button class="btn-delete" data-id="${tenant.id}">Move out</button>
            </td>
        `;
        tableBody.appendChild(row);
    });
}

// Tenants who have moved out. Their payments and any debt stay on record.
export function renderFormerTable(tenants) {
    tenants.sort((a, b) => b.movedOut.localeCompare(a.movedOut));
    document.querySelector('.tenant-table thead').innerHTML = `
        <tr><th>Unit Number</th><th>Tenant Name</th><th>Contact Details</th><th>Moved Out</th><th>Still Owes</th><th>Deposit</th><th>Actions</th></tr>
    `;
    const tableBody = document.getElementById('tenant-table-body');
    tableBody.innerHTML = tenants.length ? '' : '<tr><td colspan="7" style="text-align: center; padding: 2rem; color: var(--text-muted);">No former tenants.</td></tr>';

    tenants.forEach(tenant => {
        const owed = amountOwed(tenant);
        const movedOut = new Date(`${tenant.movedOut}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        const held = depositLeft(tenant);
        let deposit = '-';
        if (Number(tenant.deposit)) {
            if (tenant.depositRefundedOn) deposit = 'Settled';
            else deposit = held > 0 ? `KSh ${held.toLocaleString()} to settle` : 'Used up';
        }
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${escapeHTML(tenant.unit)}</td>
            <td class="nowrap">${escapeHTML(tenant.name)}</td>
            <td>${escapeHTML(tenant.phone)}</td>
            <td class="nowrap">${movedOut}</td>
            <td><span class="status-badge ${owed ? 'overdue' : 'paid'}">${owed ? `KSh ${owed.toLocaleString()}` : 'Nothing'}</span></td>
            <td class="nowrap">${deposit}</td>
            <td>
                <button class="btn-edit" data-id="${tenant.id}">Edit</button>
                <button class="btn-edit btn-restore" data-id="${tenant.id}">Restore</button>
                <button class="btn-delete" data-id="${tenant.id}">Delete</button>
            </td>
        `;
        tableBody.appendChild(row);
    });
}

function escapeHTML(str) {
    if (!str) return '';
    return str.toString()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Normalizes unit strings like "Unit 01", "01", "1" -> "1"
export const normalizeUnit = (u) => {
    if (!u) return '';
    return u.toString().replace(/unit/gi, '').trim().replace(/^0+/, '');
};

export function renderDefectsTable(defects, tenants = []) {
    const tableContainer = document.querySelector('.tenant-table');
    if (tableContainer) {
        const thead = tableContainer.querySelector('thead');
        if (thead) {
            thead.innerHTML = `
                <tr>
                    <th>Unit Number</th>
                    <th>Tenant Name</th>
                    <th>Contact Details</th>
                    <th>Active Defect</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            `;
        }
    }

    const tableBody = document.getElementById('tenant-table-body');
    if (!tableBody) return;

    tableBody.innerHTML = '';

    // Fixed defects stay in the records (and the downloaded statement) but leave this list
    defects = (defects || []).filter(d => (d.status || '').toLowerCase() !== 'fixed');

    if (defects.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 2rem; color: var(--text-muted);">No active defects found.</td></tr>`;
        return;
    }

    defects.forEach(defect => {
        const rawStatus = defect.status ? defect.status.toString().trim() : 'Pending';
        const statusVal = rawStatus.toLowerCase();
        
        let statusClass = 'overdue';
        if (statusVal === 'fixed') {
            statusClass = 'paid'; 
        } else if (statusVal === 'in progress') {
            statusClass = 'pending';
        }

        const defectUnitClean = normalizeUnit(defect.unit);
        const matchingTenant = tenants.find(t => normalizeUnit(t.unit) === defectUnitClean);

        const tenantName = matchingTenant ? matchingTenant.name : 'Unassigned';
        const contactDetails = matchingTenant ? matchingTenant.phone : '-';
        const defectText = defect.description || defect.issue || defect.title || 'Reported Issue';

        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${escapeHTML(defect.unit.toString().replace(/unit/gi, '').trim())}</td>
            <td class="nowrap">${escapeHTML(tenantName)}</td>
            <td>${escapeHTML(contactDetails)}</td>
            <td>${escapeHTML(defectText)}</td>
            <td>
                <span class="status-badge ${statusClass}">${escapeHTML(rawStatus.toUpperCase())}</span>
            </td>
            <td>
                <button class="btn-edit" data-id="${defect.id}">Edit</button>
                <button class="btn-delete" data-id="${defect.id}">Delete</button>
            </td>
        `;
        tableBody.appendChild(row);
    });
}

export function updateDashboardStats(tenants, defects = []) {
    const safeTenants = tenants || [];
    const safeDefects = defects || [];

    const totalUnitsElement = document.getElementById('total-units-count');
    if (totalUnitsElement) {
        const occupiedCount = safeTenants.length;
        totalUnitsElement.textContent = `${occupiedCount}/${totalUnits}`;
    }


    const paidTenants = safeTenants.filter(t => t.status && t.status.toLowerCase() === 'paid');
    // plus anything paid towards a month not yet paid in full
    const rentCollected = totalRent(paidTenants) + safeTenants.reduce((sum, t) => sum + (Number(t.partPaid) || 0), 0);

    const overdueTenants = safeTenants.filter(t => t.status && t.status.toLowerCase() === 'overdue');
    const pendingArrears = overdueTenants.reduce((sum, t) => sum + amountOwed(t), 0);

    const rentCollectedElement = document.getElementById('rent-collected-value');
    if (rentCollectedElement) {
        rentCollectedElement.textContent = `KSH ${rentCollected.toLocaleString()}`;
    }

    const pendingArrearsElement = document.getElementById('pending-arrears-value');
    if (pendingArrearsElement) {
        pendingArrearsElement.textContent = `KSH ${pendingArrears.toLocaleString()}`;
    }

    const activeDefectsElement = document.getElementById('active-defects-count');
    if (activeDefectsElement) {
        // Exclude fixed defects so only active/unresolved ones are counted
        const unresolvedDefects = safeDefects.filter(d => {
            const status = d.status ? d.status.toString().trim().toLowerCase() : '';
            return status !== 'fixed';
        });
        const defectCount = unresolvedDefects.length;
        activeDefectsElement.textContent = `${defectCount} ${defectCount === 1 ? 'Issue' : 'Issues'}`;
    }
}