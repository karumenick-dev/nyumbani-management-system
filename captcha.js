// Cloudflare Turnstile on the sign-in form. It stays off until a site key is added to config.js.
// Supabase checks the token on its side, using the secret key saved there (never in this code).
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let widgetId, renderedIn, token = '';

const siteKey = () => window.CONFIG.TURNSTILE_SITE_KEY;

function loadTurnstile() {
    if (window.turnstile) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SCRIPT;
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('Turnstile did not load')); };
        document.head.append(script);
    });
}

export async function showCaptcha() {
    if (!siteKey()) return;
    const box = document.getElementById('captcha-box');
    const errorBox = document.getElementById('login-error');
    try {
        await loadTurnstile();
    } catch (error) {
        errorBox.textContent = 'The CAPTCHA check did not load. Check your connection and refresh the page.';
        return;
    }
    if (renderedIn === box) return resetCaptcha();
    renderedIn = box;
    widgetId = window.turnstile.render(box, {
        sitekey: siteKey(),
        theme: document.documentElement.dataset.theme || 'auto',
        // The wide widget needs 300px, which small phones do not have
        size: box.clientWidth && box.clientWidth < 300 ? 'compact' : 'flexible',
        callback: value => { token = value; },
        'expired-callback': () => { token = ''; },
        'error-callback': () => { token = ''; },
    });
}

export const captchaMissing = () => Boolean(siteKey()) && !token;
export const captchaToken = () => token;

// A token works only once, so a new one is needed after every attempt
export function resetCaptcha() {
    token = '';
    if (renderedIn && window.turnstile) window.turnstile.reset(widgetId);
}