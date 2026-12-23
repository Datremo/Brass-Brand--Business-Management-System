# Setup: about 15 minutes, all on free tiers

This guide takes the app from this folder to a live HTTPS link that the band owner and approved managers install on their phones. You need a Supabase account, a Gmail account to send the 6-digit codes from (or another email service), and later a GitHub and a Vercel account. All are free.

Sign-in is **email + password**. A new account and a password reset are each confirmed with a **6-digit code** typed into the app (no email links, so iPhone Home Screen apps never lose the sign-in). There is no Google sign-in.

> **Try it first without any setup.** While `.env.local` has no keys, `npm run dev` starts in **Demo mode**: everything works and data stays in that browser. Demo gigs live only there; the live app never sees them.
>
> **Production never falls back to Demo silently.** A production build (`npm run build`, Vercel) without the two Supabase keys shows *"App not connected yet"* instead of opening. A public demo build needs `VITE_DEMO_MODE=true` set on purpose.

---

## 1. Create the Supabase project (2 min)

1. Go to <https://supabase.com> → **New project**. Use the **Free** plan.
2. Name it `koli-band`, set a database password, and pick the region closest to you (**Mumbai, ap-south-1**).
3. When the project is ready, open **Project Settings → API** and copy two values:
   - **Project URL**, for example `https://abcd1234.supabase.co`
   - **anon / publishable key**. Never use the `service_role` / secret key anywhere in this app.

## 2. Create the database and seed yourself as admin (2 min)

1. **SQL Editor → New query** → paste the whole of **`supabase/run_all_migrations.sql`** → **Run**.
   It contains every file in `supabase/migrations/` in order (currently 1–14). Running it again is safe. It stops with `RLS_MISSING` or `POLICY_TOO_OPEN` if any table were ever left unprotected.
2. **SQL Editor → New query** → paste the whole of **`supabase/seed_owner.sql`** → **Run**.
   It creates the band (only if none exists) and makes **ganjishubhams@gmail.com** the first admin, stored lowercase. Running it again changes nothing. The result grid lists the active admins: you should see that one email.

3. To add more admins at once: **SQL Editor → New query** → paste **`supabase/add_users.sql`**, replace the example emails at the ✏️ mark, **Run**. Each person then opens the app and taps *First time? Set up your password*. (Later, use *Settings → Approved personnel* in the app.)

Updating an app that is already live: run step 1 again **before** deploying the new version.

(Supabase CLI instead: `npx supabase link --project-ref <ref>` then `npx supabase db push`, then run the seed in the SQL Editor.)

After changing any migration, run `npm run sql:bundle` to regenerate `run_all_migrations.sql`; a test fails if you forget.

## 3. Turn on the allowlist hook (1 min)

Layer 1 of the 3-layer security: only emails on *Approved personnel* can create an account.

1. Left sidebar → **Authentication**.
2. Under *Configuration*, click **Hooks** (older dashboards: **Auth Hooks**).
3. Click **Add hook** → choose **Before User Created hook**.
4. **Hook type:** *Postgres*.
5. **Postgres Schema:** `public`.
6. **Postgres function:** `hook_block_unlisted_signups`.
7. Click **Create hook**. Make sure the toggle shows **Enabled**.

Any email that isn't active on the list is refused with *"Access restricted. Ask the band owner to add your email first."*, no account is created, and the app shows **Private App — Access Restricted**. Layers 2 and 3: row-level security on every table, and the app re-checks the list and signs out (and wipes the phone's copy for) anyone who is removed.

## 4. Email + 6-digit codes (5 min)

### 4a. Connect your own email sender (required)

Supabase's built-in sender only delivers to members of your Supabase team (your friend would get *"Email address not authorized"*), allows about 2 emails an hour, and on free projects created after 3 June 2026 it doesn't allow editing the templates in 4c. So connect your own:

**Gmail (simplest, no domain needed):**

1. On the Gmail account that will send the codes, turn on **2-Step Verification** (myaccount.google.com → Security).
2. Then open **myaccount.google.com/apppasswords**, create an app password named `Koli Band`, and copy the 16 letters.
3. In Supabase: **Authentication → Emails → SMTP Settings** (older dashboards: **Project Settings → Authentication → SMTP**) → **Enable custom SMTP**:

   | Field | Value |
   |---|---|
   | Sender email | the same Gmail address |
   | Sender name | `Koli Raja Brass Band` |
   | Host | `smtp.gmail.com` |
   | Port | `465` |
   | Username | the same Gmail address |
   | Password | the 16-letter app password (no spaces) |

4. **Save**. Supabase then allows 30 auth emails an hour; change it under **Authentication → Rate Limits** if needed.

(Any SMTP service works the same way: Brevo, Resend, Amazon SES, Postmark, ZeptoMail. Use its host, port, username and password.)

### 4b. Email provider settings

**Authentication → Sign In / Providers → Email** (older: **Providers → Email**):

1. **Enable Email provider:** on. **Confirm email:** on.
2. **Minimum password length:** `8`.
3. **Email OTP length:** `6`. **Email OTP expiration:** `3600` seconds (1 hour) is fine.
4. **Save**. If **Google** is enabled under Providers, turn it off: the app no longer uses it.

Also make sure **Allow new users to sign up** is **on** (Authentication → Sign In / Providers → *User Signups*). The hook from step 3 already keeps strangers out; turning sign-ups off would block your friend too.

### 4c. Email templates: send a code, not a link

**Authentication → Emails → Templates** (older: **Email Templates**). Replace two templates. Keep `{{ .Token }}` exactly as written: Supabase swaps it for the 6-digit code.

**Confirm signup**. Subject: `Your Koli Raja Brass Band code: {{ .Token }}`

```html
<h2>कोळी राजा ब्रास बँड</h2>
<p>Your code to set up your account / खाते तयार करण्यासाठी तुमचा कोड:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:8px;margin:16px 0">{{ .Token }}</p>
<p>Type this code in the app. It expires in 1 hour. If you didn’t ask for it, ignore this email.</p>
```

**Reset Password**. Subject: `Your Koli Raja Brass Band reset code: {{ .Token }}`

```html
<h2>कोळी राजा ब्रास बँड</h2>
<p>Your code to set a new password / नवीन पासवर्डसाठी तुमचा कोड:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:8px;margin:16px 0">{{ .Token }}</p>
<p>Type this code in the app. It expires in 1 hour. If you didn’t ask for it, ignore this email.</p>
```

Neither template needs `{{ .ConfirmationURL }}`. No redirect URLs are needed. Set **Authentication → URL Configuration → Site URL** to your app's address (`http://localhost:5173` while testing, your Vercel URL later).

### How each flow works in the app

| Flow | Steps |
|---|---|
| **Sign in** | Email + password. **Remember me on this device** (on by default) keeps you signed in after closing the app; untick it on a shared phone and the sign-in ends when the app/tab closes. |
| **First time? Set up your password** | Approved email + new password → a 6-digit code arrives → type it → signed in. If the email isn't on *Approved personnel*: **Private App — Access Restricted. Ask the band owner to add your email first.** |
| **Forgot password?** | Email → 6-digit code → type it with a new password → signed in. |
| Created a password but never typed the code | Signing in sends a fresh code and opens the code screen. |

## 5. Local run (1 min)

**`.env.local`** sits in the project root next to `package.json` (git-ignored):

```env
VITE_SUPABASE_URL=https://abcd1234.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...   # anon / publishable key only, never service_role
VITE_DEMO_MODE=false
```

Then restart the dev server (Vite reads `.env.local` only when it starts):

```bash
npm install
npm run dev                     # http://localhost:5173
```

1. The sign-in screen shows no demo button: you are live.
2. Tap **First time? Set up your password** with **ganjishubhams@gmail.com**, type the code from your inbox. The first screen is band setup.
3. Tap **Fill in the 29-member roster** (the musicians from the paper register; edit any of them later).

### Handing the band over

1. **Settings → Approved personnel** → add your friend's email. They are a full admin at once.
2. On their phone: **First time? Set up your password** with that email → code → in.
3. They open **Settings → Approved personnel** and **Revoke access** for your email. You are signed out within minutes and your phone's copy is wiped.
4. Nobody can revoke their own access, and the database refuses to remove the last admin, so the band can never lock itself out.

### Clean slate before the handover (optional)

`supabase/reset_test_data.sql` wipes every test gig, roll-call mark, ledger entry, musician, instrument and ceremony, and the audit log. It keeps the band row, *Approved personnel* and all passwords. Read its header first:

1. On every device: wait for **Synced**, then **☰ → Sign out** (this clears the device's copy).
2. SQL Editor → paste the file → change `'no'` to `'RESET'` on the ✏️ line → **Run**.
3. Sign in again: the app opens at band setup, where **Fill in the 29-member roster** is one tap.

## 6. Deploy free on Vercel (2 min)

1. Push this folder to a **private** GitHub repository.
2. On <https://vercel.com>, choose **Add New → Project**, import the repository, and use the **Vite** preset:
   - Build command: `npm run build`
   - Output directory: `dist`
3. Under **Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   With your own domain, also add `VITE_SITE_URL` (for example `https://koliraja.in`): the QR code and link previews use it. Without it they use the project's production address on Vercel.
4. Deploy, then put the production URL into Supabase's **Site URL** (step 4c).

`vercel.json` already handles the following:

- SPA routing;
- a no-cache header for `sw.js`, so updates arrive;
- immutable caching for hashed assets.

### The band's public website and QR code

Customers scan a QR code and see `your-address/band`: no app, no sign-in. In the app open **Website & QR**, save a phone number and a few lines about the band, check **Preview**, then switch the website on. Print the code only after the final web address is in place: the code contains that address.

Visitors can call one database function, `public_band_page()`. It returns the promo text, programs, instruments and (if switched on) musicians' names, and nothing at all while the website is off. A second one, `log_band_lead()`, counts a lead when a visitor opens WhatsApp or the phone (no name or number is stored); *Stats* shows the totals.

## 7. Keep the free project awake (1 min)

Supabase pauses free projects after about a week without activity. That would happen during the off-season.

`.github/workflows/supabase-keepalive.yml` sends a read-only ping to the public `health_check` view every **Sunday and Thursday at 00:00 UTC**. It uses only the anon key.

In GitHub, open **Repository → Settings → Secrets and variables → Actions** and add:

| Secret | Value |
|---|---|
| `SUPABASE_URL` | `https://<your-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | the anon / publishable key |

Then open **Actions → Supabase keep-alive → Run workflow** once to confirm it goes green.

GitHub turns off scheduled workflows in repositories with no commits for 60 days. If that happens, re-enable it from the Actions tab or push any commit.

## 8. Install on the phones

| Phone | What to do |
|---|---|
| **Android (Chrome)** | Open the link and tap **Install the app** (Settings, or the banner on the empty Gigs screen). |
| **iPhone (Safari)** | Tap Share, then **Add to Home Screen**. Open the app from the home screen and sign in there. iOS keeps a separate sign-in for Safari and for the installed app. The in-app guide walks through this. |

When a new version is deployed, a **"A new version is ready → Update"** banner appears. It never interrupts a roll call in progress.

---

## Everyday commands

```bash
npm run dev         # local dev server
npm run typecheck   # TypeScript, no emit
npm run test        # Vitest: payroll engine, 22 edge cases, property tests, paper-register fixtures,
                    #         SQL migrations + RLS in real Postgres (PGlite), stats, register export
npm run build       # typecheck + production build + service worker
npm run verify:sql  # only the database security tests
```

## Backups

Any admin can export a backup from **Settings → Backup → Download full backup**. It produces a ZIP that contains:

- `backup.json`, a complete snapshot;
- CSV sheets: members, gigs, the register (one row per musician per gig), the ledger and balances.

Online, the backup comes from the server. Offline, it comes from the phone's copy and says so.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Private App — Access Restricted" when setting up a password | The email isn't active under *Settings → Approved personnel* (or `seed_owner.sql` wasn't run). Add it, then try again. |
| "Private app — access restricted" after signing in | Same: the account exists but its email was revoked. Re-add it under *Approved personnel*. |
| "App not connected yet" on the live site | Vercel is missing `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`. Add them and redeploy. |
| Still in Demo mode locally | `.env.local` keys are empty or the dev server wasn't restarted after saving them. |
| Code never arrives | Check Spam. Custom SMTP (4a) must be on; Gmail needs an app password, not your normal password. Wait for the 60-second resend timer. |
| "Email address not authorized" | Supabase is still using its built-in sender: finish step 4a. |
| The email has a link instead of a code | The template wasn't changed (4c). Tapping the link once still confirms the email; then sign in with your password. |
| "That code is wrong or has expired" | Use the newest email only (each resend replaces the old code), or tap **Send a new code**. |
| "New accounts are switched off" | Turn on *Allow new users to sign up* (4b). The hook still keeps strangers out. |
| "Sync paused" pill | Open *Settings → Sync*. *Changes the server refused* lists anything RLS rejected. The server's version is kept. |
| Finalize says the other phone changed the gig | Expected: both phones edited at once. The latest version is loaded, so review it and finalize again. |
