## nyumbani-management-system
Rent, arrears and residential defect tracker for a small block of units, built with plain JavaScript and a Supabase database, with an owner login.

## Live demo link (GitHub Pages)
https://karumenick-dev.github.io/nyumbani-management-system/

## Features list (bullet points)
* Full CRUD Operations: Perform Create, Read, Update (`PUT`), and Delete actions on a Supabase database.

* Responsive Design: Adaptable layout built with semantic HTML and a cohesive 3-color palette that scales across mobile, tablet, and desktop screens.

* Input Validation & State Feedback: Checks on unit numbers, names and statuses, with error messages when a request fails.

* Payment History: See each tenant's payments by month, remove a wrong entry, and get a warning if a month is already paid.

* Any Size of Property: Owners choose how many units they have (up to 500) when they first sign in, and can change it later.

* CAPTCHA: Cloudflare Turnstile on the sign-in form, checked by Supabase, to keep bots out.

* Demo: [Try it without signing in](https://karumenick-dev.github.io/nyumbani-management-system/?demo). It uses made-up data held in the browser and never touches the database.

* Former Tenants: "Move out" keeps a tenant's payments and any debt on record, and frees the unit. No rent falls due after the move-out date.

* Rent Changes: Months that fell due before a change keep the old rent.

* Dark Mode: The app starts in light mode. A button in the header switches to dark until you next sign in.

* Monthly Reset: A Paid tenant becomes Overdue the day after their due date. Recording a payment moves the due date on a month. Arrears count every month missed since the due date, and paying several months at once records one entry per month.

* Forgot Password: An emailed link lets an owner choose a new password. In Supabase, add the live site under Authentication → URL Configuration. Supabase's built-in email only reaches your own team (2 per hour), so set up custom SMTP for other owners.

* Defect Form: Report and update defects on a single form, choosing from occupied units.

* Tenant Form: Add and edit tenants on a single form, with each unit's own monthly rent. The unit list offers only empty units.

* Statements: Download the tenant roster and defect history as PDF, and rent payments and arrears as PDF, Excel or CSV.

* Modular JavaScript Architecture: Clean separation of DOM manipulation, network requests, and application logic using ES6 modules.

* Automated Testing: Tests that run the app in a simulated browser with a fake backend, with at least 50% line coverage.

## Technologies used
* HTML: Semantic markup for accessible, clean document structure without embedded script logic.

* CSS: Responsive web design using media queries, modern layout systems, and custom color properties.

* JavaScript: Modular scripting handling DOM interactions, form validation, and asynchronous HTTP calls to Supabase.

* Supabase: Database and owner login. Row level security means each owner can only reach their own records.

* Git & GitHub: Version control utilizing feature branches, pull requests, a Project Board, and continuous deployment via GitHub Pages.

* Testing: Node.js's native test runner (`node --test`) with jsdom.

## How to run it locally
You need Node.js 22.12 or newer to run the tests.

1. Clone the repository and open the folder:

   ```bash
   git clone https://github.com/karumenick-dev/nyumbani-management-system.git
   cd nyumbani-management-system
   ```

2. Create a Supabase project, then run `setup.sql` in its SQL Editor.
3. Under Authentication, add your user and turn off new sign-ups.
4. Put your project URL and publishable key in `config.js`.
   For the CAPTCHA, create a Cloudflare Turnstile widget, put its **site key** in `config.js`, and paste its **secret key** into Supabase under Authentication → Attack Protection. Never put the secret key in the code.
5. Open `index.html` with the VS Code Live Server extension. Opening the file directly will not work, because the app uses JavaScript modules.

## Running the tests
```bash
npm install
npm test
npm run test:coverage
```
The tests use a fake backend, so they do not change the live data.

## Limitations
Only the owner can sign in. There is no "forgot password" screen yet. Rent status does not reset each month.

## One or two sentences on what I learned
Through building this project, I strengthened my understanding of modular JavaScript organization. I also gained practical experience in how to use Figma for creating a wireframe for easier UI/UX design and how to move from a mock server to a real database with secure login.

## Figma Wireframe Link
https://www.figma.com/design/emC9kqHzezsVF5YfujKMN5/Nyumbani-Management-System-Wireframe?node-id=0-1&t=V7JVk58ssecwNgau-1

## Google Slides Link
https://docs.google.com/presentation/d/15TkdSYiSR2m42_0L2r-Pal7Rv3eMIXnYcswbI04Fcaw/edit?slide=id.p1#slide=id.p1

**Updating an existing project:** run `upgrade.sql`, then `upgrade-2.sql`, once each in the Supabase SQL Editor.

## Part Payments
Use **Record a payment** on the tenant's form and enter any amount. The oldest month is paid first. Whatever does not complete a month is kept towards the next, and the balance stays in arrears. Once part payments exist, only the newest payment can be removed, so remove them newest first.

## Receipts
Open the tenant with **Edit** and click **Receipt** beside a saved payment to download a PDF.

## Deposits
Enter the deposit on the tenant's form. After they move out, open them under **Former tenants** to record deductions and the refund date. To use the deposit for unpaid rent, record a payment with the method **Deposit**.

## SMS Reminders
**Send SMS** appears beside overdue tenants. It shows the message first, and allows one reminder per tenant per day. Sending is charged per message, through either service:

- [Twilio](https://www.twilio.com) for tenants in most countries. Some countries require you to register a sender first, and a trial account cannot send your own message text.
- [Africa's Talking](https://africastalking.com) for tenants in African countries.

1. Create an account with one of them.
2. In Supabase, open **Edge Functions**, choose **Deploy a new function**, **Via Editor**, name it `send-reminder` and paste in `supabase/functions/send-reminder/index.ts`.
3. In the function's settings, turn off **Verify JWT with legacy secret**. The function checks the sign-in itself.
4. Under **Edge Functions**, **Secrets**, add the secrets for your service:
   - Twilio: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (your Twilio number, sender name or Messaging Service SID).
   - Africa's Talking: `AT_USERNAME`, `AT_API_KEY`, and `AT_SENDER_ID` if you have a registered sender name.
5. Outside Kenya, also add `DEFAULT_COUNTRY_CODE` (for example `44`). Numbers saved with `+` and a country code work from anywhere.

With Africa's Talking, the username `sandbox` and a sandbox key test in their simulator without sending real messages. Never put a key in the website's code. Keep public sign-ups turned off, so that nobody else can spend your SMS credit.