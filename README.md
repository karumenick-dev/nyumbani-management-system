# Nyumbani Management System

Track tenants, rent, arrears, deposits and repairs for a residential property, from a phone or a computer.

## What you get

- **Tenants:** add, edit, move out and restore. Former tenants keep their payment history and any debt.
- **Rent:** monthly due dates, arrears for every month missed, part payments, and old rents kept after a rent change.
- **Receipts:** a PDF receipt for any saved payment.
- **Deposits:** record what is held, used for rent, deducted and refunded.
- **SMS reminders** (optional, charged per message).
- **Defects:** report repairs and follow them until fixed.
- **Statements:** tenant roster and defects as PDF; rent and arrears as PDF, Excel or CSV.
- **Sign-in:** email and password, CAPTCHA and "Forgot password".
- **Also:** up to 500 units, dark mode, and a demo that needs no sign-in (add `?demo` to your address).

Amounts are shown in Kenya shillings (KSh), and the payment methods are M-Pesa, Bank, Cash and Deposit.

---

# Setup guide

Follow the steps in order. Steps 1 to 6 are needed. Step 7 (SMS) is optional.

## Before you start

Create accounts with:

| Service | Used for |
|---|---|
| [GitHub](https://github.com) | Holding your copy of the site and publishing it |
| [Supabase](https://supabase.com) | Your database and sign-in |
| [Cloudflare](https://www.cloudflare.com) | The CAPTCHA (Turnstile) |
| An email service, such as Gmail | Sending password reset emails |

Each service has its own prices and limits. Check them before you rely on a free plan.

In this guide, replace `YOUR-USERNAME` with your GitHub username and `YOUR-REPO` with your repository name. Your site's address will be:

```
https://YOUR-USERNAME.github.io/YOUR-REPO/
```

Menu names in these services change from time to time. If one differs, look for the closest match.

## 1. Put the files on GitHub

1. Create a new repository.
2. Upload all the project files, keeping the folders as they are.

## 2. Create your database

1. In Supabase, create a new project. Keep the database password somewhere safe.
2. Open **SQL Editor**, paste in all of `setup.sql` and click **Run**. You should see "Success. No rows returned".

Run `setup.sql` only. The `upgrade` files are for older copies.

## 3. Create your sign-in

In Supabase:

1. **Authentication → Users → Add user → Create new user.** Enter your email and a strong password, and tick **Auto Confirm User**.
2. **Authentication → Sign In / Providers:**
   - Turn **off** "Allow new users to sign up". This matters: anyone who can sign up could use your project.
   - Turn **off** anonymous sign-ins.
   - In the **Email** provider, set the minimum password length to 8.

## 4. Connect the site to your services

1. In Cloudflare, open **Turnstile** and add a widget. Add `YOUR-USERNAME.github.io` as a hostname. Copy the **site key** and **secret key**.
2. In Supabase, open **Authentication → Attack Protection**, enable CAPTCHA protection, choose **Turnstile** and paste the **secret key**.
3. In Supabase, copy your **Project URL** and **publishable key** from the project settings (API keys).
4. Open `config.js` and replace all three values with your own:

```js
window.CONFIG = {
    SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
    SUPABASE_KEY: 'sb_publishable_...',
    TURNSTILE_SITE_KEY: 'your Turnstile SITE key'
};
```

**Important:** only the publishable key and the site key belong in this file. Never put the Supabase secret or `service_role` key, or the Turnstile secret key, in any file.

5. In `index.html`, change the two addresses that begin `https://karumenick-dev.github.io/nyumbani-management-system/` (the `og:url` and `og:image` lines) to your own address. These control the preview shown when your link is shared.

## 5. Publish the site

1. Save your changes to GitHub.
2. In your repository, open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, then **main** and **/ (root)**, and save.
3. Wait a few minutes, then open your address.

## 6. Set up password reset emails

1. In Supabase, open **Authentication → URL Configuration**. Set **Site URL** to your site's address, and add the same address under **Redirect URLs**.
2. Open **Authentication → Emails → SMTP Settings** and turn on custom SMTP. Without it, Supabase's built-in email only reaches your own team, a few times an hour.

For Gmail:

| Setting | Value |
|---|---|
| Sender email | your Gmail address |
| Sender name | Nyumbani Admin |
| Host | `smtp.gmail.com` |
| Port | `465` |
| Username | your Gmail address |
| Password | a Google **App Password** (needs 2-Step Verification). Not your normal password. |

3. On the sign-in page, type your email and click **Forgot password?** to check that the email arrives.

## 7. SMS reminders (optional)

**Send SMS** appears beside overdue tenants. It shows the message before sending, and allows one reminder per tenant per day. Until you complete this step, the button reports that SMS is not set up.

Choose one service:

- [Twilio](https://www.twilio.com) for tenants in most countries. A trial account cannot send your own message text, and some countries require you to register a sender first.
- [Africa's Talking](https://africastalking.com) for tenants in African countries.

Then:

1. Create an account and get your keys.
2. In Supabase, open **Edge Functions → Deploy a new function → Via Editor**. Name it `send-reminder`, replace the sample code with `supabase/functions/send-reminder/index.ts`, and deploy.
3. In the function's settings, turn off **Verify JWT with legacy secret**. The function checks the sign-in itself.
4. Under **Edge Functions → Secrets**, add the secrets for your service:

| Service | Secrets |
|---|---|
| Twilio | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (number, sender name or Messaging Service SID) |
| Africa's Talking | `AT_USERNAME`, `AT_API_KEY`, and `AT_SENDER_ID` if you have a registered sender name |

5. Outside Kenya, also add `DEFAULT_COUNTRY_CODE` (for example `44`).

To test Africa's Talking without sending real messages, use the username `sandbox` with a sandbox key. Messages then appear only in their simulator.

## Check that everything works

- [ ] You can sign in, and the CAPTCHA appears.
- [ ] You are asked how many units you have.
- [ ] You can add a tenant and record a payment.
- [ ] **Receipt** downloads a PDF.
- [ ] **Move out**, then **Restore**, works.
- [ ] The password reset email arrives.
- [ ] Sign-ups are turned off in Supabase.

---

# Using the system

**Rent.** A Paid tenant becomes Overdue the day after the due date. Use **Edit → Record a payment** and enter any amount. The oldest month is paid first, and what does not complete a month counts towards the next. Once there are part payments, only the newest payment can be removed.

**Rent changes.** Months already due keep the old rent. If the old figure was a mistake, untick the box on the form.

**Moving out.** **Move out** frees the unit and stops new rent falling due. Find the tenant under **Former tenants**.

**Deposits.** Enter the deposit on the tenant's form. After move-out, record deductions and the refund date there. To use the deposit for unpaid rent, record a payment with the method **Deposit**.

**Phone numbers.** For SMS, write numbers with `+` and the country code, such as `+254 712 345 678`.

## Good to know

- Each sign-in sees only its own records.
- A free Supabase project may be paused after a period of inactivity. Restore it from the Supabase dashboard.
- Keep your own copies of important records by downloading the statements regularly.
- Tenant details are personal information. Follow the data protection law where you operate.

---

# For developers

Plain HTML, CSS and JavaScript modules, with Supabase for the database and sign-in. There is no build step.

To run it on your computer, open the folder with the VS Code Live Server extension. Opening `index.html` directly will not work. Add `?demo` to the address to try it without a database. To sign in locally, also add `localhost` to your Turnstile widget.

To run the tests (Node.js 22.12 or newer):

```bash
npm install
npm test
```

The tests use a fake backend, so they do not touch your data.

**Updating an older copy:** run `upgrade.sql`, then `upgrade-2.sql`, once each in the Supabase SQL Editor, before publishing the new files.