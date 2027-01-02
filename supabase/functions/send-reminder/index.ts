// Sends one rent reminder SMS, through Twilio (worldwide) or Africa's Talking (African countries).
// The SMS key stays here, in Supabase secrets, and never reaches the website.
// Twilio secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM (a number, sender name or Messaging Service SID).
// Africa's Talking secrets: AT_USERNAME, AT_API_KEY, and optionally AT_SENDER_ID.
// If the Twilio ones are set, Twilio is used. DEFAULT_COUNTRY_CODE (254 unless set) is for numbers written without one.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: object) => Response.json(body, { status, headers: cors });

// Turns a number into the +country form. +44..., 0044... are kept; local numbers such as 0712 345 678
// get the default country code.
export function toInternational(phone: string, countryCode = '254') {
    const code = countryCode.replace(/\D/g, '');
    let number = String(phone || '').replace(/[\s\-().]/g, '').replace(/^00/, '+');
    if (!number.startsWith('+')) {
        if (!/^\d{7,15}$/.test(number)) return null;
        // already has the country code, just without the +
        const complete = number.startsWith(code) && number.length >= code.length + 9;
        number = `+${complete ? number : code + number.replace(/^0/, '')}`;
    }
    return /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
}

// Today's date where the owner is, for the limit of one reminder a day
function dateIn(timeZone: unknown) {
    const format = (zone: string) => new Date().toLocaleDateString('en-CA', { timeZone: zone });
    try {
        return format(String(timeZone || 'UTC'));
    } catch {
        return format('UTC');
    }
}

// Each sender resolves to '' when the message was accepted, or the reason it was refused
async function sendWithTwilio(to: string, text: string) {
    const sid = Deno.env.get('TWILIO_ACCOUNT_SID')!;
    const from = Deno.env.get('TWILIO_FROM')!;
    const form = new URLSearchParams({ To: to, Body: text });
    form.set(from.startsWith('MG') ? 'MessagingServiceSid' : 'From', from);
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: `Basic ${btoa(`${sid}:${Deno.env.get('TWILIO_AUTH_TOKEN')}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
    });
    const result = await response.json().catch(() => null);
    return response.ok && result?.sid ? '' : result?.message || `status ${response.status}`;
}

async function sendWithAfricasTalking(to: string, text: string) {
    const username = Deno.env.get('AT_USERNAME')!;
    const form = new URLSearchParams({ username, to, message: text });
    const senderId = Deno.env.get('AT_SENDER_ID');
    if (senderId) form.set('from', senderId);
    const host = username === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
    const response = await fetch(`https://${host}/version1/messaging`, {
        method: 'POST',
        headers: { apiKey: Deno.env.get('AT_API_KEY')!, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
    });
    const result = await response.json().catch(() => null);
    const recipient = result?.SMSMessageData?.Recipients?.[0];
    // 100 processed, 101 sent, 102 queued
    if (response.ok && [100, 101, 102].includes(recipient?.statusCode)) return '';
    return recipient?.status || result?.SMSMessageData?.Message || `status ${response.status}`;
}

function chooseSender() {
    const has = (...names: string[]) => names.every(name => Deno.env.get(name));
    if (has('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM')) return sendWithTwilio;
    if (has('AT_USERNAME', 'AT_API_KEY')) return sendWithAfricasTalking;
    return null;
}

const anonKey = () => {
    const keys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
    return Deno.env.get('SUPABASE_ANON_KEY') || (keys ? Object.values(JSON.parse(keys))[0] as string : '');
};

Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (request.method !== 'POST') return reply(405, { error: 'Use POST.' });

    // Only a signed-in owner may send, and row security limits them to their own tenants
    const authorization = request.headers.get('Authorization') || '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, anonKey(), { global: { headers: { Authorization: authorization } } });
    const { data: { user } } = await db.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
    if (!user) return reply(401, { error: 'Sign in again, then retry.' });

    const { tenantId, message, timeZone } = await request.json().catch(() => ({}));
    const text = typeof message === 'string' ? message.trim() : '';
    if (!tenantId || !text || text.length > 320) return reply(400, { error: 'The message is missing or too long.' });

    const { data: tenant } = await db.from('tenants').select('phone, lastReminder').eq('id', tenantId).single();
    if (!tenant) return reply(404, { error: 'That tenant was not found.' });
    const to = toInternational(tenant.phone, Deno.env.get('DEFAULT_COUNTRY_CODE') || '254');
    if (!to) return reply(400, { error: 'That phone number does not look right. Write it with + and the country code, such as +254 712 345 678.' });

    const send = chooseSender();
    if (!send) return reply(500, { error: 'Add the Twilio or Africa\'s Talking secrets to the function in Supabase.' });

    // One reminder per tenant per day. Marked first, so two quick requests cannot both send.
    const today = dateIn(timeZone);
    const { data: claimed, error: claimError } = await db.from('tenants').update({ lastReminder: today })
        .eq('id', tenantId).or(`lastReminder.is.null,lastReminder.neq.${today}`).select('id');
    if (claimError) return reply(500, { error: 'Could not record the reminder. Has upgrade-2.sql been run?' });
    if (!claimed?.length) return reply(429, { error: 'This tenant has already been reminded today.' });
    const release = () => db.from('tenants').update({ lastReminder: tenant.lastReminder }).eq('id', tenantId);

    try {
        const reason = await send(to, text);
        if (!reason) return reply(200, { sent: true });
        console.error('SMS refused:', reason);
        await release();
        return reply(502, { error: `The SMS service refused the message: ${reason}` });
    } catch (error) {
        console.error('SMS failed:', error);
        await release();
        return reply(502, { error: 'Could not reach the SMS service. Try again later.' });
    }
});