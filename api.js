// All reading and writing of data goes through Supabase.
import { applyMonthlyReset } from './rent.js';

let client;

function db() {
    if (!client) client = window.supabase.createClient(window.CONFIG.SUPABASE_URL, window.CONFIG.SUPABASE_KEY);
    return client;
}

async function run(query) {
    const { data, error } = await query;
    if (error) {
        console.error('Database error:', error);
        throw error;
    }
    return data;
}

// The database sets these itself, so they are never sent back in an update
const changesOnly = ({ id, user_id, ...fields }) => fields;

export async function getSession() {
    const { data } = await db().auth.getSession();
    return data.session;
}

export async function signIn(email, password, captchaToken) {
    const options = captchaToken ? { captchaToken } : undefined;
    const { error } = await db().auth.signInWithPassword({ email, password, options });
    if (error) throw error;
}

// Emails a link that brings the owner back here to choose a new password
export async function sendPasswordReset(email, captchaToken) {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await db().auth.resetPasswordForEmail(email, { redirectTo, captchaToken: captchaToken || undefined });
    if (error) throw error;
}

export async function updatePassword(password) {
    const { error } = await db().auth.updateUser({ password });
    if (error) throw error;
}

export async function signOut() {
    await db().auth.signOut();
}

// The number of units is kept on the owner's account. null means it has not been chosen yet.
export async function getUnitCount() {
    const { data, error } = await db().auth.getUser();
    if (error) throw error;
    return Number(data.user.user_metadata?.totalUnits) || null;
}

export async function saveUnitCount(totalUnits) {
    const { error } = await db().auth.updateUser({ data: { totalUnits } });
    if (error) throw error;
}

const list = table => run(db().from(table).select('*').order('id'));
const add = (table, row) => run(db().from(table).insert(row));
// .single() makes an update that changes nothing count as a failure
const update = (table, id, row) => run(db().from(table).update(changesOnly(row)).eq('id', id).select().single());
const remove = (table, id) => run(db().from(table).delete().eq('id', id));

// Every screen and statement reads tenants through here, so the monthly reset applies everywhere
export const getAllTenants = async () => (await list('tenants')).map(applyMonthlyReset);
export const getTenants = async () => (await getAllTenants()).filter(t => !t.movedOut);
export const getFormerTenants = async () => (await getAllTenants()).filter(t => t.movedOut);
export const addTenant = tenant => add('tenants', tenant);
export const updateTenant = (id, tenant) => update('tenants', id, tenant);
export const removeTenant = id => remove('tenants', id);

// The message is sent by the send-reminder function in Supabase, which holds the SMS key
export async function sendReminder(tenantId, message) {
    const { error } = await db().functions.invoke('send-reminder', { body: { tenantId, message, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
    if (!error) return;
    if (error.context?.status === 404) throw new Error('SMS is not set up yet. Deploy the send-reminder function in Supabase.');
    const details = await error.context?.json?.().catch(() => null);
    throw new Error(details?.error || 'The SMS could not be sent. Try again later.');
}

export const getDefects = () => list('defects');
export const addDefect = defect => add('defects', defect);
export const updateDefect = (id, defect) => update('defects', id, defect);
export const removeDefect = id => remove('defects', id);