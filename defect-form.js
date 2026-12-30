// The full-page form for adding and editing a residential defect.
import { normalizeUnit } from './ui.js';
import { today } from './reports.js';
import { getTenants, addDefect, updateDefect } from './api.js';

let editing = null; // the defect being edited, or null when adding
let tenants = [];
let onSaved = () => {};

const $ = id => document.getElementById(id);
const field = name => $('defect-form').elements[name];
const tenantFor = unit => tenants.find(t => normalizeUnit(t.unit) === normalizeUnit(unit));

function showTenant() {
    const unit = field('unit').value;
    field('tenant').value = unit ? tenantFor(unit)?.name || 'Unassigned' : '';
}

// The date fixed is only asked for when a defect is marked Fixed
function showFixedDate() {
    const fixed = field('status').value === 'FIXED';
    $('fixed-date-field').hidden = !fixed;
    if (fixed && !field('fixedDate').value) field('fixedDate').value = today();
}

export async function openDefectForm(defect = null) {
    tenants = await getTenants();
    editing = defect;
    $('defect-form').reset();
    $('defect-error').textContent = tenants.length || defect ? '' : 'Add a tenant first, then you can report a defect for their unit.';
    $('defect-title').textContent = defect ? 'Edit Defect' : 'Add Defect';

    // Only units with a tenant can be picked, plus the unit already on the record
    const units = tenants.map(t => t.unit).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
    const current = defect && (tenantFor(defect.unit)?.unit ?? defect.unit);
    if (current && !units.includes(current)) units.push(current);
    field('unit').replaceChildren(new window.Option('Select a unit', ''), ...units.map(u => new window.Option(u, u)));

    field('unit').value = current || '';
    field('description').value = defect?.description || '';
    field('status').value = defect?.status || 'Pending';
    field('reportedDate').value = defect ? defect.reportedDate || '' : today();
    field('fixedDate').value = defect?.fixedDate || '';
    showTenant();
    showFixedDate();

    document.querySelector('.main-workspace').classList.add('form-open');
    $('defect-form-view').hidden = false;
}

export function closeDefectForm() {
    document.querySelector('.main-workspace').classList.remove('form-open');
    $('defect-form-view').hidden = true;
}

async function save() {
    const unit = field('unit').value;
    const description = field('description').value.trim();
    const status = field('status').value;
    if (!unit || !description) throw new Error('Fill in all the fields marked *.');

    const fixed = status === 'FIXED';
    const defect = {
        ...editing,
        unit,
        description,
        status,
        reportedDate: field('reportedDate').value || null,
        fixedDate: fixed ? field('fixedDate').value || today() : null,
        // remembered for the history, in case the tenant later moves out
        tenantName: fixed ? editing?.tenantName || tenantFor(unit)?.name || 'Unassigned' : null,
    };

    if (editing) await updateDefect(editing.id, defect);
    else await addDefect(defect);
}

export function setupDefectForm(afterSave) {
    onSaved = afterSave;
    field('unit').addEventListener('change', showTenant);
    field('status').addEventListener('change', showFixedDate);
    $('defect-back').addEventListener('click', closeDefectForm);
    $('defect-cancel').addEventListener('click', closeDefectForm);

    $('defect-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        $('defect-error').textContent = '';
        $('defect-save').disabled = true; // stops a double click saving twice
        try {
            await save();
            closeDefectForm();
            await onSaved();
        } catch (error) {
            console.error('Failed to save defect:', error);
            $('defect-error').textContent = error.message || 'Failed to save. Please try again.';
        } finally {
            $('defect-save').disabled = false;
        }
    });
}