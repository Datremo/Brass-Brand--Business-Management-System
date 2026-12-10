# Mobile QA checklist

Run this on **one real Android phone (Chrome)** and **one real iPhone (Safari, then the installed app)** before each season, and after any big change. Use Demo mode or a test band, never the live band's money.

Mark each line ✅ or ❌. Add the phone model next to any ❌.

## Install and update
- [ ] Android: the **Install the app** button shows Chrome's install prompt, and the icon appears on the home screen.
- [ ] iPhone: the *Add to Home Screen* guide matches what Safari shows. The installed app opens full screen with no Safari bars.
- [ ] Icon, splash colour and app name (`Koli Band`) look right on the home screen.
- [ ] After a new deploy, the **"A new version is ready → Update"** banner appears and Update reloads into the new version.
- [ ] Airplane mode, then cold start the installed app: it opens and shows existing gigs.

## Sign-in
- [ ] Email + password sign-in works; a wrong password says so; **Create account** works for an allowlisted email.
- [ ] **Forgot password** emails a link; opening it shows *Set a new password*, and the new password works.
- [ ] Email + password sign-in works in the installed app (on iOS, sign in inside the installed app, not in Safari).
- [ ] **First time? Set up your password** → 6-digit code from the inbox → signed in. An email not on *Approved personnel* shows **Private App — Access Restricted**.
- [ ] **Forgot password?** → code + new password → signed in.
- [ ] **Remember me** on: still signed in after closing and reopening the app. Off: signed out after closing it.
- [ ] The 6-digit email code arrives. The numeric keypad shows, iOS offers the code from Mail as autofill, and sign-in succeeds.
- [ ] An email that is not on the allowlist sees "This account isn't on the band's list".
- [ ] Sign out with pending changes is refused, with a count.

## Layout guardrails
- [ ] No horizontal scrolling on any screen, at 360 px and at 430 px width.
- [ ] Notch and home indicator: the header, tab bar, sticky thumb bar and sheet footers never sit under them.
- [ ] Tapping any input does **not** zoom the page (iOS zooms on inputs under 16 px).
- [ ] Every money field opens the **numeric keypad**: total call, tips, bus, other, fees, payout.
- [ ] The keyboard never covers the focused field inside bottom sheets (Vaul `repositionInputs`).
- [ ] Every button and pill is easy to hit with a thumb (48 px). The ⋮ row menu doesn't trigger the status pill by mistake.
- [ ] Rotate to landscape and back: nothing breaks. Portrait is the expected use.

## Android Back button
- [ ] With a sheet open, **Back closes the sheet**, not the screen.
- [ ] Two stacked sheets (row options → replacement): Back closes only the top one.
- [ ] Back from the gig workspace goes to the Gigs list.

## Language
- [ ] The मराठी/English toggle in the header switches every label instantly, including toasts, pills, sheet titles and errors.
- [ ] Marathi text is never clipped: matras above and below (कोळी, क्लॅरिनेट, ट्रम्पेट) show fully in pills, chips and tabs.
- [ ] Numbers use Latin digits and Indian grouping in both languages (₹1,00,000).

## Roll call (sessions mode)
- [ ] A new gig with हळद, वरात and लग्न creates 3 session tabs. Each session appears once.
- [ ] **All present** marks everyone. **Undo** in the toast restores the previous marks.
- [ ] Tapping a pill cycles Not marked → Present → Absent → Present, with a short vibration on Android and a spring animation.
- [ ] Row ⋮ → *Cancel for this session* → replacement sheet → pick a musician or add a guest. The row reads "Cancelled → Name" and the replacement appears indented under it.
- [ ] A replacement is credited only for the sessions they covered (e.g. 1/2 → 50%).
- [ ] The session tab shows a ✓ when complete. The thumb-bar CTA changes to **Next session**, then **Money box**, then **Review & finalize**.
- [ ] Active shares and ₹ per 100% share in the thumb bar update instantly.

## Roll call (Direct % mode)
- [ ] The ✓✗ / % toggle switches modes. The 0 · 25 · 50 · 75 · 100 buttons set attendance per musician.
- [ ] Finalize stays blocked until every musician has a %.

## Money box and finalize
- [ ] The 2×2 money grid recalculates the per-member breakdown live while typing.
- [ ] Tap a member's amount → lock sheet → lock. The locked amount is paid exactly and others are re-split.
- [ ] The footer check (✓ Musicians + बँड + expenses = money in) is green.
- [ ] ₹10 rounding: all amounts end in 0, and leftovers go to the बँड rows.
- [ ] Finalize offline (live mode) gives "You're offline" and nothing changes.
- [ ] Finalize online locks the gig, and People balances increase by the sheet amounts.
- [ ] **Reopen** requires a reason. Re-finalizing shows "Gig edited ±₹" in the member's history, not two credits.
- [ ] **Settle all** on a finalized gig lists everyone still owed (advances kept back), and paying turns the card into "Everyone is paid".

## Share sheet (A4 register)
- [ ] When the sheet opens, the preview thumbnail appears within about 3 s.
- [ ] **Share image to WhatsApp** opens the system share sheet with WhatsApp. The image in the chat is sharp and readable.
- [ ] In the image, Devanagari is correctly shaped: no broken conjuncts or floating matras, and all 29 + बँड rows fit on one A4 page.
- [ ] **Share PDF** gives an A4 PDF with the same image. It opens in Drive or the Files app.
- [ ] **Print A4** shows only the register in print preview, on one page.
- [ ] **Share as text** / **Copy text** gives a readable WhatsApp message with names, attendance and amounts.
- [ ] On a browser without file sharing, image and PDF download instead.

## People and payouts
- [ ] Balance pills: green = band owes, amber = owes band, grey = settled. Filters and instrument chips work.
- [ ] **Log payout** pre-fills the full balance. Paying more shows a warning. After saving, the balance updates and the entry shows "by name".
- [ ] **Give advance (उचल)** makes the balance amber.
- [ ] **Send statement** opens WhatsApp to that member's phone number (with 91 added).
- [ ] An admin can reverse a payout (with a reason).

## Two phones (live mode)
- [ ] Phone A marks session 1 while phone B marks session 2. Both phones show both after syncing.
- [ ] Phone A goes offline and marks attendance. The pill shows **Offline · Saved on phone**. Online again, it shows **Syncing…** then **Synced**.
- [ ] Both phones edit the money box offline. After syncing, the last edit wins per field and nothing is lost silently.
- [ ] Phone B finalizes while phone A has unsynced edits. Phone A's finalize says the other phone changed the gig.

## Settings and users
- [ ] Every admin can change band settings, the sheet language preset, users and backups.
- [ ] Adding a third, fourth… admin works; removing yourself or the last admin is refused.
- [ ] On a desktop (≥1024px) the sidebar shows, and sheets open as a right-side panel.
- [ ] **Download full backup** shares or downloads a ZIP containing `backup.json` and 5 CSVs. The CSVs open in Google Sheets with Marathi intact.
- [ ] The rounding and split-mode change hint says it applies to new gigs only. Old finalized sheets are unchanged.

## Storage
- [ ] Settings → Sync shows "Phone storage protected" on Android Chrome after install.
- [ ] Clear site data in a test profile, then sign in again: everything comes back from the server.
