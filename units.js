// The "how many units do you have?" screen. The answer is saved to the owner's account.
import { setTotalUnits, getTotalUnits, normalizeUnit } from './ui.js';
import { getTenants, saveUnitCount } from './api.js';

export const MAX_UNITS = 500;

let onDone = () => {};
let lowest = 1; // there must be room for the tenants already recorded

const $ = id => document.getElementById(id);

export async function openUnitsScreen({ firstTime = false } = {}) {
    const tenants = await getTenants();
    lowest = Math.max(1, tenants.length, ...tenants.map(t => Number(normalizeUnit(t.unit)) || 0));

    $('units-input').value = firstTime ? Math.max(16, lowest) : getTotalUnits();
    $('units-error').textContent = '';
    $('units-cancel').hidden = firstTime;
    document.querySelector('.app-container').hidden = true;
    $('units-screen').hidden = false;
}

export function closeUnitsScreen() {
    $('units-screen').hidden = true;
}

export function setupUnitsScreen(done) {
    onDone = done;

    $('units-cancel').addEventListener('click', () => {
        closeUnitsScreen();
        document.querySelector('.app-container').hidden = false;
    });

    $('units-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const count = Number($('units-input').value);

        if (!Number.isInteger(count) || count < 1 || count > MAX_UNITS) {
            $('units-error').textContent = `Enter a whole number from 1 to ${MAX_UNITS}.`;
            return;
        }
        if (count < lowest) {
            $('units-error').textContent = `You already have tenants recorded up to ${lowest} units, so enter ${lowest} or more.`;
            return;
        }

        try {
            await saveUnitCount(count);
            setTotalUnits(count);
            closeUnitsScreen();
            await onDone();
        } catch (error) {
            console.error('Failed to save the number of units:', error);
            $('units-error').textContent = 'Could not save. Check your connection and try again.';
        }
    });
}