import { renderFormerTable, renderTenantTable, renderDefectsTable, updateDashboardStats, setTotalUnits, normalizeUnit } from './ui.js';
import { openUnitsScreen, closeUnitsScreen, setupUnitsScreen } from './units.js';
import { amountOwed, depositLeft } from './rent.js';
import { today, rosterReport, arrearsReport, defectsReport, downloadPdf, downloadExcel, downloadCsv } from './reports.js';
import { openTenantForm, closeTenantForm, setupTenantForm } from './tenant-form.js';
import { openDefectForm, closeDefectForm, setupDefectForm } from './defect-form.js';
import { getTenants, getAllTenants, getFormerTenants, updateTenant, removeTenant, getDefects, removeDefect, getSession, signIn, signOut, getUnitCount, sendPasswordReset, updatePassword, sendReminder } from './api.js';
import { showCaptcha, captchaMissing, captchaToken, resetCaptcha } from './captcha.js';

let showingFormer = false; // the Tenant Roster can show former tenants instead

// The link under the totals, only on the Tenant Roster
async function showFormerLink(onRoster) {
    const link = document.getElementById('former-toggle');
    const count = onRoster ? (await getFormerTenants()).length : 0;
    link.hidden = !count && !showingFormer;
    link.classList.toggle('back', showingFormer); // swaps the icon
    link.textContent = showingFormer ? 'Back to current tenants' : `Former tenants (${count})`;
}

async function showFormer() {
    showingFormer = true;
    renderFormerTable(await getFormerTenants());
    document.querySelector('.page-title').textContent = 'Former Tenants';
    document.getElementById('add-tenant-btn').style.display = 'none';
    document.getElementById('download-pdf').hidden = true;
    const tenants = await getTenants();
    updateDashboardStats(tenants, await getDefects());
    await showFormerLink(true);
}

const showRoster = () => document.querySelector('.nav-item').click();

document.addEventListener('DOMContentLoaded', async () => {
    console.log("Nyumbani Management System initialized.");
    setupEventListeners();
    setupSidebarNavigation();
    setupDownloads();
    setupLogin();
    setupTenantForm(() => showingFormer ? showFormer() : document.querySelector('.nav-item.active').click());
    document.getElementById('former-toggle').addEventListener('click', async () => {
        try {
            if (showingFormer) showRoster();
            else await showFormer();
        } catch (error) {
            console.error('Failed to show former tenants:', error);
            alert('Could not load former tenants. Check your connection and try again.');
        }
    });
    setupDefectForm(refreshDefects);
    setupUnitsScreen(showDashboard);

    // A password reset email links back here with details after the "#".
    // Read them before Supabase starts, because it removes them.
    const link = new URLSearchParams(window.location.hash.slice(1));

    try {
        if (await getSession()) {
            if (link.get('type') === 'recovery') showNewPassword();
            else await showApp();
        } else {
            showLogin(link.get('error') ? 'That reset link has expired or was already used. Request a new one.' : '');
        }
    } catch (error) {
        console.error("Failed to start:", error);
        showLogin("Could not reach the database. Check the settings in config.js and your connection.");
    }
});

function showLogin(message = '') {
    closeTenantForm();
    closeDefectForm();
    closeUnitsScreen();
    window.resetTheme?.();
    document.getElementById('password-screen').hidden = true;
    document.getElementById('tenant-table-body').innerHTML = '';
    document.querySelector('.app-container').hidden = true;
    document.getElementById('login-screen').hidden = false;
    document.getElementById('login-error').textContent = message;
    showCaptcha();
}

function showNewPassword() {
    document.getElementById('login-screen').hidden = true;
    document.getElementById('password-screen').hidden = false;
}

// After signing in, a new owner is first asked how many units they have
async function showApp() {
    const units = await getUnitCount();
    document.getElementById('login-screen').hidden = true;

    if (!units) return openUnitsScreen({ firstTime: true });
    setTotalUnits(units);
    await showDashboard();
}

async function showDashboard() {
    document.querySelector('.app-container').hidden = false;
    closeTenantForm();
    closeDefectForm();

    // Always start on the Tenant Roster
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach((item, i) => item.classList.toggle('active', i === 0));
    document.querySelector('.page-title').textContent = 'Tenant Roster';
    document.getElementById('download-excel').hidden = true;
    document.getElementById('download-csv').hidden = true;

    showingFormer = false;
    document.getElementById('download-pdf').hidden = false;
    await loadAppData();
}

function setupLogin() {
    const form = document.getElementById('login-form');
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const errorBox = document.getElementById('login-error');
        errorBox.textContent = '';
        if (captchaMissing()) {
            errorBox.textContent = 'Please complete the CAPTCHA check first.';
            return;
        }
        try {
            const token = captchaToken();
            await signIn(document.getElementById('login-email').value.trim(), document.getElementById('login-password').value, token)
                .finally(resetCaptcha);
            form.reset();
            await showApp();
        } catch (error) {
            errorBox.textContent = error.message || "Sign in failed.";
        }
    });

    const leave = async () => {
        await signOut();
        showLogin();
    };
    document.getElementById('forgot-password').addEventListener('click', async () => {
        const message = document.getElementById('login-error');
        const email = document.getElementById('login-email').value.trim();
        if (!email) {
            message.textContent = 'Type your email above, then click "Forgot password?" again.';
            return;
        }
        if (captchaMissing()) {
            message.textContent = 'Please complete the CAPTCHA check first.';
            return;
        }
        message.textContent = 'Sending...';
        try {
            await sendPasswordReset(email, captchaToken()).finally(resetCaptcha);
            message.textContent = 'If that email has an account, a reset link is on its way. Check your inbox and spam folder.';
        } catch (error) {
            message.textContent = error.message || 'Could not send the email. Try again later.';
        }
    });

    document.getElementById('password-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const errorBox = document.getElementById('password-error');
        const password = document.getElementById('new-password').value;
        errorBox.textContent = '';
        if (password.length < 8 || password !== document.getElementById('confirm-password').value) {
            errorBox.textContent = 'Enter at least 8 characters, the same in both boxes.';
            return;
        }
        try {
            await updatePassword(password);
            event.target.reset();
            document.getElementById('password-screen').hidden = true;
            await showApp();
        } catch (error) {
            errorBox.textContent = error.message || 'Could not save the password.';
        }
    });

    document.getElementById('sign-out-btn').addEventListener('click', leave);
    document.getElementById('password-cancel').addEventListener('click', leave);
    document.getElementById('units-sign-out').addEventListener('click', leave);

    document.getElementById('change-units').addEventListener('click', async () => {
        try {
            await openUnitsScreen();
        } catch (error) {
            console.error("Failed to open the units screen:", error);
            alert("Could not load your units. Check your connection and try again.");
        }
    });
}

function setupDownloads() {
    const formats = { 'download-pdf': downloadPdf, 'download-excel': downloadExcel, 'download-csv': downloadCsv };
    Object.entries(formats).forEach(([id, download]) => {
        document.getElementById(id).addEventListener('click', async () => {
            const view = document.querySelector('.nav-item.active').innerText.trim();
            try {
                // the accounts include former tenants
                const tenants = view.includes('Rent & Arrears') ? await getAllTenants() : await getTenants();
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
        await showFormerLink(true);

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


async function refreshDefects() {
    const defects = await getDefects();
    const tenants = await getTenants();
    renderDefectsTable(defects, tenants);
    updateDashboardStats(tenants, defects);
}

function setupEventListeners() {
    document.getElementById('add-tenant-btn').addEventListener('click', async () => {
        try {
            await openTenantForm();
        } catch (error) {
            console.error("Failed to open the tenant form:", error);
            alert("Could not load your units. Check your connection and try again.");
        }
    });

    document.getElementById('add-defect-btn').addEventListener('click', async () => {
        try {
            await openDefectForm();
        } catch (error) {
            console.error("Failed to open the defect form:", error);
            alert("Could not load your tenants. Check your connection and try again.");
        }
    });

    const tableBody = document.getElementById('tenant-table-body');
    if (tableBody) {
        tableBody.addEventListener('click', async (event) => {
            if (showingFormer) return formerAction(event.target);
            if (event.target.classList.contains('btn-remind')) return remind(event.target);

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
                        if (!tenantToDelete) return;
                        const owed = amountOwed(tenantToDelete);
                        const held = depositLeft(tenantToDelete);
                        const debt = (owed ? ` They still owe KSh ${owed.toLocaleString()}.` : '')
                            + (held > 0 ? ` You hold KSh ${held.toLocaleString()} of their deposit; settle it under Former tenants.` : '');

                        if (confirm(`Move out ${tenantToDelete.name}?${debt} Their records are kept under Former tenants.`)) {
                            await updateTenant(recordId, { ...tenantToDelete, movedOut: today() });
                            const updatedTenants = await getTenants();
                            const updatedDefects = await getDefects();
                            renderTenantTable(updatedTenants);
                            updateDashboardStats(updatedTenants, updatedDefects);
                            await showFormerLink(true);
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

                        await openDefectForm(defectToEdit);
                    } else {
                        const tenants = await getTenants();
                        const tenantToEdit = tenants.find(t => t.id.toString() === recordId.toString());

                        if (!tenantToEdit) return;

                        await openTenantForm(tenantToEdit);
                    }
                } catch (error) {
                    console.error("Failed to update record:", error);
                    alert("Failed to update record.");
                }
            }
        });
    }
}

// Shows the SMS to be sent, and sends it once the owner agrees
async function remind(button) {
    const id = button.getAttribute('data-id');
    button.disabled = true; // stops a double click sending twice
    try {
        const tenant = (await getTenants()).find(t => t.id.toString() === id);
        const owed = tenant ? amountOwed(tenant) : 0;
        const message = owed && reminderText(tenant, owed);
        if (!message || !confirm(`Send this SMS to ${tenant.name} on ${tenant.phone}?\n\n${message}`)) {
            button.disabled = false;
            return;
        }
        await sendReminder(tenant.id, message);
        button.textContent = 'Reminded';
        alert(document.documentElement.classList.contains('demo')
            ? 'This is the demo, so no SMS was sent.'
            : `SMS sent to ${tenant.name}.`);
    } catch (error) {
        console.error('Failed to send the reminder:', error);
        button.disabled = false;
        alert(error.message);
    }
}

function reminderText(tenant, owed) {
    const due = new Date(tenant.rentDueDate);
    const coming = !Number.isNaN(due.getTime()) && due.toLocaleDateString('en-CA') >= today();
    const state = coming ? `is due on ${tenant.rentDueDate}` : 'is overdue';
    return `Hello ${tenant.name.trim().split(/\s+/)[0]}, your rent for unit ${tenant.unit} ${state}. Amount due: KSh ${owed.toLocaleString('en-KE')}. Kindly pay soon. Thank you. - Nyumbani`;
}

// Edit, Restore and Delete in the former tenants list
async function formerAction(button) {
    const id = button.getAttribute('data-id');
    if (!id) return;
    try {
        const tenant = (await getFormerTenants()).find(t => t.id.toString() === id);
        if (!tenant) return;

        if (button.classList.contains('btn-restore')) {
            if ((await getTenants()).some(t => normalizeUnit(t.unit) === normalizeUnit(tenant.unit))) {
                alert(`Unit ${tenant.unit} is occupied, so ${tenant.name} cannot be restored to it.`);
            } else if (confirm(`Restore ${tenant.name} to unit ${tenant.unit}? Only do this if they were moved out by mistake.`)) {
                await updateTenant(id, { ...tenant, movedOut: null });
                showRoster();
            }
        } else if (button.classList.contains('btn-edit')) {
            await openTenantForm(tenant);
        } else if (button.classList.contains('btn-delete')) {
            const held = depositLeft(tenant);
            const unsettled = held > 0 && !tenant.depositRefundedOn ? ` KSh ${held.toLocaleString()} of their deposit is not marked as refunded.` : '';
            if (confirm(`Permanently delete ${tenant.name}?${unsettled} Their payment history will be lost. This cannot be undone.`)) {
                await removeTenant(id);
                await showFormer();
            }
        }
    } catch (error) {
        console.error('Failed to update a former tenant:', error);
        alert('That did not work. Check your connection and try again.');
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
            closeTenantForm();
            closeDefectForm();

            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');
            showingFormer = false;
            document.getElementById('download-pdf').hidden = false;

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
                await showFormerLink(!sectionName.includes('Residential Defects') && !isAccounts);

            } catch (error) {
                console.error(`Failed to load view for ${sectionName}:`, error);
            }
        });
    });
}