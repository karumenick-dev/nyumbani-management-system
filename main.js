import { renderTenantTable, renderDefectsTable, updateDashboardStats, RENT_PER_UNIT, normalizeUnit } from './ui.js';
import { today, rosterReport, arrearsReport, defectsReport, downloadPdf, downloadExcel, downloadCsv } from './reports.js';
import { getTenants, addTenant, removeTenant, updateTenant, getDefects, removeDefect, updateDefect, addDefect, getSession, signIn, signOut } from './api.js';

document.addEventListener('DOMContentLoaded', async () => {
    console.log("Nyumbani Management System initialized.");
    setupEventListeners();
    setupSidebarNavigation();
    setupDownloads();
    setupLogin();

    try {
        if (await getSession()) await showApp();
        else showLogin();
    } catch (error) {
        console.error("Failed to start:", error);
        showLogin("Could not reach the database. Check the settings in config.js and your connection.");
    }
});

function showLogin(message = '') {
    document.getElementById('tenant-table-body').innerHTML = '';
    document.querySelector('.app-container').hidden = true;
    document.getElementById('login-screen').hidden = false;
    document.getElementById('login-error').textContent = message;
}

async function showApp() {
    document.getElementById('login-screen').hidden = true;
    document.querySelector('.app-container').hidden = false;

    // Always start on the Tenant Roster
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach((item, i) => item.classList.toggle('active', i === 0));
    document.querySelector('.page-title').textContent = 'Tenant Roster';
    document.getElementById('download-excel').hidden = true;
    document.getElementById('download-csv').hidden = true;

    await loadAppData();
}

function setupLogin() {
    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const errorBox = document.getElementById('login-error');
        errorBox.textContent = '';
        try {
            await signIn(document.getElementById('login-email').value.trim(), document.getElementById('login-password').value);
            form.reset();
            await showApp();
        } catch (error) {
            errorBox.textContent = error.message || "Sign in failed.";
        }
    });

    document.getElementById('sign-out-btn').addEventListener('click', async () => {
        await signOut();
        showLogin();
    });
}

// Asks for the details of a rent payment. Returns null if it is cancelled or not a full payment.
function askPayment() {
    const entered = prompt("Amount received (KSh):", RENT_PER_UNIT);
    if (entered === null) return null;
    const amount = Number(entered.replace(/,/g, ''));
    if (!(amount >= RENT_PER_UNIT)) {
        alert(`Enter at least KSh ${RENT_PER_UNIT}. Part payments are not supported yet.`);
        return null;
    }
    const method = prompt("Payment method (M-Pesa / Bank / Cash):", "M-Pesa");
    if (method === null) return null;
    const reference = prompt("Reference or receipt number (optional):") || "";
    return { date: today(), amount, method: method.trim(), reference: reference.trim() };
}

function setupDownloads() {
    const formats = { 'download-pdf': downloadPdf, 'download-excel': downloadExcel, 'download-csv': downloadCsv };
    Object.entries(formats).forEach(([id, download]) => {
        document.getElementById(id).addEventListener('click', async () => {
            const view = document.querySelector('.nav-item.active').innerText.trim();
            try {
                const tenants = await getTenants();
                let report;
                if (view.includes('Residential Defects')) report = defectsReport(await getDefects(), tenants);
                else if (view.includes('Rent & Arrears')) report = arrearsReport(tenants);
                else report = rosterReport(tenants);
                await download(report);
            } catch (error) {
                console.error("Failed to create the statement:", error);
                alert("Failed to create the statement. Check your connection and try again.");
            }
        });
    });
}

async function loadAppData() {
    try {
        const tenants = await getTenants();
        const defects = await getDefects();
        renderTenantTable(tenants);
        updateDashboardStats(tenants, defects);

        const addTenantBtn = document.getElementById('add-tenant-btn');
        const addDefectBtn = document.getElementById('add-defect-btn');
        if (addTenantBtn) addTenantBtn.style.display = 'inline-block';
        if (addDefectBtn) addDefectBtn.style.display = 'none';
    } catch (error) {
        console.error("Failed to load application data:", error);
        const tableBody = document.getElementById('tenant-table-body');
        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align: center; color: var(--danger-color); padding: 2rem;">
                        Failed to connect to the server. Check your connection and refresh the page.
                    </td>
                </tr>
            `;
        }
    }
}


function setupEventListeners() {
    const addTenantBtn = document.getElementById('add-tenant-btn');
    if (addTenantBtn) {
        addTenantBtn.addEventListener('click', async () => {
            const unit = prompt("Enter Unit Number (e.g., 04):");
            if (!unit) return;
            try {
                const currentTenants = await getTenants();
                const unitExists = currentTenants.some(
                    t => t.unit && t.unit.toString().trim().toLowerCase() === unit.trim().toLowerCase()
                );

                if (unitExists) {
                    alert(`Unit ${unit} is already occupied! Please choose a different unit number.`);
                    return;
                }
            } catch (error) {
                console.error("Failed to validate unit availability:", error);
                alert("Error checking unit availability. Please try again.");
                return;
            }
            const name = prompt("Enter Tenant Full Name:");
            if (!name) return;
            const phone = prompt("Enter Phone Number:");
            const rentDueDate = prompt("Enter Rent Due Date (e.g., Nov 30, 2026):") || "Pending";
            const answer = (prompt("Enter Status (Paid / Overdue):") || "").trim().toLowerCase();
            const payment = answer === "paid" ? askPayment() : null;
            const status = payment ? "Paid" : "Overdue";
            const newTenant = {
                unit: unit.trim(),
                name,
                phone: phone || "N/A",
                rentDueDate,
                status,
                payments: payment ? [payment] : []
            };

            try {
                await addTenant(newTenant);
                const tenants = await getTenants();
                const defects = await getDefects();
                renderTenantTable(tenants);
                updateDashboardStats(tenants, defects);
            } catch (error) {
                alert("Failed to add new tenant. Check console for details.");
            }
        });
    }

    const addDefectBtn = document.getElementById('add-defect-btn');
    if (addDefectBtn) {
        addDefectBtn.addEventListener('click', async () => {
            const unit = prompt("Enter Unit Number (e.g., 01):");
            if (!unit) return;
            const description = prompt("Enter Defect Description (e.g., Faulty tap):");
            if (!description) return;

            const newDefect = {
                unit: unit.trim(),
                description: description.trim(),
                status: "Pending",
                reportedDate: today()
            };

            try {
                await addDefect(newDefect);
                const defects = await getDefects();
                const tenants = await getTenants();
                renderDefectsTable(defects, tenants);
                updateDashboardStats(tenants, defects);
            } catch (error) {
                console.error("Failed to add defect:", error);
                alert("Failed to add defect. Check console for details.");
            }
        });
    }

    const tableBody = document.getElementById('tenant-table-body');
    if (tableBody) {
        tableBody.addEventListener('click', async (event) => {
            
            if (event.target.classList.contains('btn-delete')) {
                const recordId = event.target.getAttribute('data-id');
                const activeNav = document.querySelector('.nav-item.active');
                const viewName = activeNav ? activeNav.innerText.trim() : '';

                try {
                    const tenants = await getTenants();
                    const defects = await getDefects();

                    if (viewName.includes('Residential Defects')) {
                        const defectToDelete = defects.find(d => d.id.toString() === recordId.toString());
                        const defectDesc = defectToDelete ? `Unit ${defectToDelete.unit} (${defectToDelete.description})` : 'this defect record';

                        if (confirm(`Are you sure you want to delete ${defectDesc}?`)) {
                            await removeDefect(recordId);
                            const updatedDefects = await getDefects();
                            const updatedTenants = await getTenants();
                            renderDefectsTable(updatedDefects, updatedTenants);
                            updateDashboardStats(updatedTenants, updatedDefects);
                        }
                    } else {
                        const tenantToDelete = tenants.find(t => t.id.toString() === recordId.toString());
                        const tenantName = tenantToDelete ? tenantToDelete.name : `tenant record ID ${recordId}`;

                        if (confirm(`Are you sure you want to delete ${tenantName}? Their payment history will be deleted too, so download the Rent & Arrears statement first.`)) {
                            await removeTenant(recordId);
                            const updatedTenants = await getTenants();
                            const updatedDefects = await getDefects();
                            renderTenantTable(updatedTenants);
                            updateDashboardStats(updatedTenants, updatedDefects);
                        }
                    }
                } catch (error) {
                    alert("Failed to delete record.");
                }
            }

            if (event.target.classList.contains('btn-edit')) {
                const recordId = event.target.getAttribute('data-id');
                const activeNav = document.querySelector('.nav-item.active');
                const viewName = activeNav ? activeNav.innerText.trim() : '';

                try {
                    if (viewName.includes('Residential Defects')) {
                        const defects = await getDefects();
                        const defectToEdit = defects.find(d => d.id.toString() === recordId.toString());

                        if (!defectToEdit) return;

                        const newStatus = prompt(
                            `Update Defect Status for Unit ${defectToEdit.unit}:\nEnter status (FIXED / IN PROGRESS):`,
                            'IN PROGRESS'
                        );

                        if (newStatus !== null) {
                            const trimmedStatus = newStatus.trim().toUpperCase();
                            if (trimmedStatus === 'FIXED' || trimmedStatus === 'IN PROGRESS') {
                                const changes = { ...defectToEdit, status: trimmedStatus };
                                if (trimmedStatus === 'FIXED') {
                                    const tenant = (await getTenants()).find(t => normalizeUnit(t.unit) === normalizeUnit(defectToEdit.unit));
                                    changes.fixedDate = today();
                                    changes.tenantName = tenant ? tenant.name : 'Unassigned';
                                }
                                await updateDefect(recordId, changes);

                                const updatedDefects = await getDefects();
                                const tenants = await getTenants();
                                renderDefectsTable(updatedDefects, tenants);
                                updateDashboardStats(tenants, updatedDefects);
                            } else {
                                alert("Invalid status! Please enter either 'FIXED' or 'IN PROGRESS'.");
                            }
                        }
                    } else if (viewName.includes('Rent & Arrears')) {

                        const tenants = await getTenants();
                        const tenantToEdit = tenants.find(t => t.id.toString() === recordId.toString());

                        if (!tenantToEdit) return;

                        const newStatus = prompt(
                            `Update Rent Status for Unit ${tenantToEdit.unit} (${tenantToEdit.name}):\nEnter status (Paid / Overdue):`,
                            tenantToEdit.status || 'Paid'
                        );

                        if (newStatus !== null) {
                            const trimmedStatus = newStatus.trim();
                            const formattedStatus = trimmedStatus.charAt(0).toUpperCase() + trimmedStatus.slice(1).toLowerCase();
                            
                            if (formattedStatus === 'Paid' || formattedStatus === 'Overdue') {
                                const changes = { ...tenantToEdit, status: formattedStatus };
                                if (formattedStatus === 'Paid' && tenantToEdit.status !== 'Paid') {
                                    const payment = askPayment();
                                    if (!payment) return;
                                    changes.payments = [...(tenantToEdit.payments || []), payment];
                                }
                                await updateTenant(recordId, changes);
                                
                                document.querySelector('.nav-item.active').click();
                            } else {
                                alert("Invalid status! Please enter either 'Paid' or 'Overdue'.");
                            }
                        }
                    } else {

                        const tenants = await getTenants();
                        const tenantToEdit = tenants.find(t => t.id.toString() === recordId.toString());

                        if (!tenantToEdit) return;

                        const newName = prompt("Edit Tenant Name:", tenantToEdit.name);
                        if (newName === null) return;

                        const newPhone = prompt("Edit Phone Number:", tenantToEdit.phone);
                        if (newPhone === null) return;

                        const newUnit = prompt("Edit Unit Number:", tenantToEdit.unit);
                        if (newUnit === null) return;

                        const newRentDueDate = prompt("Edit Rent Due Date (e.g., Oct 31, 2026):", tenantToEdit.rentDueDate || "Pending");
                        if (newRentDueDate === null) return;

                        const newStatus = prompt("Edit Status (Paid / Overdue):", tenantToEdit.status);
                        if (newStatus === null) return;

                        const unit = newUnit.trim();
                        const status = newStatus.trim().toLowerCase();
                        if (!newName.trim() || !unit) return alert("Name and unit are required.");
                        if (!['paid', 'overdue'].includes(status)) return alert("Status must be Paid or Overdue.");
                        if (tenants.some(t => t.id !== tenantToEdit.id && String(t.unit).trim().toLowerCase() === unit.toLowerCase()))
                            return alert(`Unit ${unit} is already occupied.`);

                        const updatedData = {
                            ...tenantToEdit,
                            name: newName.trim(),
                            phone: newPhone.trim(),
                            unit: newUnit.trim(),
                            rentDueDate: newRentDueDate.trim(),
                            status: status === 'paid' ? 'Paid' : 'Overdue'
                        };

                        if (updatedData.status === 'Paid' && tenantToEdit.status !== 'Paid') {
                            const payment = askPayment();
                            if (!payment) return;
                            updatedData.payments = [...(tenantToEdit.payments || []), payment];
                        }

                        await updateTenant(recordId, updatedData);
                        const updatedTenants = await getTenants();
                        const defects = await getDefects();
                        renderTenantTable(updatedTenants);
                        updateDashboardStats(updatedTenants, defects);
                    }
                } catch (error) {
                    console.error("Failed to update record:", error);
                    alert("Failed to update record.");
                }
            }
        });
    }
}

function setupSidebarNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const pageTitle = document.querySelector('.page-title');
    const addTenantBtn = document.getElementById('add-tenant-btn');
    const addDefectBtn = document.getElementById('add-defect-btn');

    navItems.forEach(item => {
        item.addEventListener('click', async (e) => {
            e.preventDefault();

            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');

            const sectionName = item.innerText.trim();

            // Excel and CSV are only offered for the accounts
            const isAccounts = sectionName.includes('Rent & Arrears');
            document.getElementById('download-excel').hidden = !isAccounts;
            document.getElementById('download-csv').hidden = !isAccounts;

            if (pageTitle) {
                pageTitle.textContent = sectionName;
            }

            try {
                const tenants = await getTenants();
                const defects = await getDefects();

                if (sectionName.includes('Residential Defects')) {
                    renderDefectsTable(defects, tenants);
                    if (addTenantBtn) addTenantBtn.style.display = 'none';
                    if (addDefectBtn) addDefectBtn.style.display = 'inline-block';
                } else if (sectionName.includes('Rent & Arrears')) {
                    const arrearsTenants = tenants.filter(t => t.status && t.status.toLowerCase() === 'overdue');
                    renderTenantTable(arrearsTenants);
                    if (addTenantBtn) addTenantBtn.style.display = 'none';
                    if (addDefectBtn) addDefectBtn.style.display = 'none';
                } else {
                    renderTenantTable(tenants);
                    if (addTenantBtn) addTenantBtn.style.display = 'inline-block';
                    if (addDefectBtn) addDefectBtn.style.display = 'none';
                }

                updateDashboardStats(tenants, defects);

            } catch (error) {
                console.error(`Failed to load view for ${sectionName}:`, error);
            }
        });
    });
}