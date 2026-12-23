# Changelog

## Next version (not released yet)

Fixed:

- Zerodha: a portfolio file whose layout the app does not recognise no longer sets the portfolio to 0. If the sheet states its own total, that is used; if not, the row keeps its previous figure and time, and a message says so.
- **View** opens the report behind the figure on the row, not a newer file the app could not read. **Folder** still opens the newest file.
- Closing a bank or broker window in the middle of a login or download now says exactly that, instead of "logged in" or a technical error.
- After restoring a backup, the trend lines and "since yesterday" no longer compare with the vault that was replaced.
- The "X needs you" message goes away when that bank's login ends during a bulk refresh too, and stays while the login is yours to finish (Fyers, Upstox, Suresh Rathi).

## 0.3.27 — livelier dashboard

New, all under **⚙ Settings & data → Appearance & sound…**:

- **Themes:** Dark (as before), AMOLED (true black) and Ledger (light, paper-like).
- **Sounds:** Off / Minimal / Classic, with a volume slider and a test button for each sound. **Off is the default**; the short unlock chime the app always had still plays. Different tones for banks and brokers, a soft one for a failed login, "your turn", "all done", and a ka-ching when an IPO bid is filed. A speaker button next to the Gmail pill switches sounds on and off.
- **Spoken summary** (off by default): says "6 of 7 updated" when a bulk refresh finishes.
- **"Your turn" alert** (on by default): when a bank needs an OTP, a CAPTCHA or a click, Windows shows a notification and the taskbar button flashes. Clicking the notification brings that bank window to the front, and the message goes away once the login is through.
- **Motion:** follows the Windows "Animation effects" setting, or can be reduced for this app only.

On the dashboard:

- Balances count up and flash ▲ green / ▼ red. For a loan outstanding the colours are the other way round: owing more is red.
- A row shimmers while it fetches, then shows a ✓. A ring round each bank and broker logo drains as the figure gets older and turns red after 3 days.
- 30-day trend lines and "▲ ₹12,400 since yesterday" on the totals, built from the balances already in the vault.
- "Fresh today ✓" per family and "All N members fresh today ✓". Confetti when a bulk refresh finishes with nothing failed.
- A greeting (with your name, if you add it) and the number of mainboard IPOs open, closing today and opening tomorrow.
- Each family has its own colour; change it in **Edit family**.
- Dialogs: Tab stays inside, and closing one puts the keyboard back on the button that opened it.

Fixed:

- A broker report the app cannot open (for example still password-protected) no longer looks like an update. The file is saved, a message says the figure is unchanged, and the row keeps its previous figure **and that figure's time**. Before, the time jumped to "just now" beside an old or blank figure.
- The "Excess" figure in an open family card is no longer red. Like the "Over" pill, being above the minimum is neutral; only a shortfall is red.
- Dhan and Angel: when the app asks you to finish the login yourself (PIN, MPIN or QR code), it now waits up to 90 s for you. Before, it moved on at once and could navigate away while you were typing.

## 0.3.26

- ICICI (and the other banks on the shared flow: HDFC, Axis, BoB, PNB): login no longer returns before you finish the OTP / security step. On 17 Dec ICICI showed an OTP-type screen, no OTP box was found within 2 s, and the app went on 9 s later to look for the balance before login was done. It now waits up to 5 min for the dashboard: account words, with no password or OTP box on screen.
- The balance read polls for 20 s (then opens Account Summary and polls 15 s) instead of one look after 3 s. When nothing is found, the log records one masked line describing the page.
- Wide screens: the broker table no longer stretches across the whole row (max 780 px), so Funds, Portfolio, Positions and Updated stay together.

## 0.3.25

- SBI: after the login form, the app now waits up to 5 min for whichever comes next instead of giving up after 30 s. An OTP step is an OTP-labelled box, a 6/8-digit box or single-digit boxes; the user types the OTP. The dashboard is detected separately. On 14 Dec the OTP screen matched none of the old selectors, so login stopped and the balance was read on the login page. Any unrecognised screen is logged once as a masked line describing it.
- SBI balance: polls the landing page for up to 20 s, then opens Accounts / Account Summary if needed. When nothing is found, it logs what the page shows.

## 0.3.24

- Angel One Save & Open now reads the figures. Angel's "Your Holding Details" file is password-protected, so the spreadsheet reader refused it. The app now unlocks its own copy with the member's saved details (PAN in capitals first, then client ID, login ID, date of birth formats, mobile), using `officecrypto-tool` (MIT). The Downloads copy is untouched. Passwords are never logged; the log says which detail worked, or that none did.
- Each report download logs how many summaries and holdings were read.
- The "Updated" time no longer gets cut ("69d a…"): it is 14 px, not 20 px bold. Below 1450 px wide, banks stack above brokers, so the broker table keeps all its columns (on a 1230 px window it was squeezed to ~430 px).

## 0.3.23

- Angel One: when the OTP is typed in the browser (Gmail not connected), the login carries on at once instead of waiting 5 minutes. Angel's dashboard also mentions "OTP", so the old text check never saw the step end. It now uses Angel's own screen detection.
- Dhan / mStock: the same "OTP still showing" check needs an OTP-style input on screen and treats a PIN screen as done.

## 0.3.22 — UI audit fixes

- Bank balances are no longer cut off ("53,…"). The bank column is wider, amounts wrap instead of truncating, and the narrow layout (below 1100 px) no longer computes an ~800,000 px column.
- Totals: "Total" is now **Bank total** (savings + FD), with a new **Overall** (bank total + holdings + broker funds − loan outstanding) and a **Loan O/S** chip. The family page shows the same row, plus the minimum-balance check.
- Any bank or broker figure older than 3 days is greyed, with an amber ⏱ on its time. The family pill counts stale banks and brokers.
- Deleting a family only happens inside **Edit family**, by typing its name. The red Delete button, the sidebar ✕ and the edit-mode ✕ are gone.
- "Spreadsheet" is renamed **All Balances** to match the sidebar. Import/Export Excel, Change master password, Backup and Gmail move to a **⚙ Settings & data** group.
- Family rows: figures on one line, actions on their own line. "Over" the minimum is neutral; only "Short" is red.
- AU IPO picker shows each member's AU savings and age; balances under ₹15,000 (≈ one lot) are flagged amber.
- Positions show "—" instead of 0.
- Unlock screen: show/hide password, Caps Lock warning, developer credit. The sidebar credit now has LinkedIn and both websites, and the email link opens.
- Minimum text size is 11 px (was 8–10 px in 45 places). Sidebar items work with Tab + Enter/Space.
- Holdings & Funds: **Net worth** tile and **Bank (net)** column. Members with only bank accounts are listed too.

## 0.3.21

- Dhan login: click the visible "Show login with Mobile". Dhan's QR-first login page also has a zero-size copy of that button for its phone layout, earlier in the page. The app picked that hidden one and waited 30 s ("Neither mobile field nor mobile-switch button appeared"). Checked live: the mobile box now appears at once.
- Angel One Save & Open: wait for the holdings list, then look for the Download icon button with each candidate checked on its own, visible only. In 0.3.20 the combined lookup could match the hidden tooltip text too, which counted as "not found", and it gave up after 2.5 s. The page snapshot in the log now lists up to 40 buttons with their icons.

## 0.3.20

- Angel One **Save & Open**: click the holdings page's icon-only Download button (a `<button>` with `span.icon-download`, "Download" only in its tooltip). It saves "Your Holding Details" (xlsx). The app had looked for a button named "Download" and stopped with "download button not found".

## 0.3.19

- Removed the **Chrome** button next to each bank (and its copy-details popup), added in 0.3.18. The owner does not need it.

## 0.3.18

- AU Bank login: the password (and username) are typed again. AU moved to a newer Angular Material, so the old class-based selector matched nothing. Fields are now found by their form names (`userid`, `passwd`, `captchaval`), visible boxes only. AU's page also has a hidden duplicate password box.
- New **Chrome** button next to each bank: opens that bank in a normal Chrome window (no automation, separate profile per member and bank) and shows copy buttons for the user ID and password. AU's site now runs Cloudflare bot detection. After an automated login its menus stop responding, so use this window for anything past the balance.
- New **Holdings & Funds** page (Tools): equity holdings and broker funds per member and per family, with tick boxes to choose which families and members make up the total. The choice is remembered on this PC.
- Family rows and the overall row on the main dashboard also show **Holdings** and **Broker funds** totals.

## 0.3.17

- Dhan: after the separate Journal by Dhan login, open Holdings from inside the Journal. Jumping straight to the holdings address sent it back to the login page. A remembered device that shows only "Proceed Ahead to Trade" is now clicked through instead of waiting for a mobile-number box.
- Angel One: funds, holdings and positions use Angel's current web pages (www.angelone.in/trade/account/trading-balance-summary, /trade/portfolio/equity, /trade/orders/positions), taken from Angel's own app. The TradeOne addresses guessed in 0.3.16 don't exist.

## 0.3.16

- Kotak: Withdrawable comes from Accounts/Deposits → Savings / Current account (Withdrawable column). Outstanding stays the overdraft's negative balance. The dashboard shows both (Avail / O/S).
- Angel One: the new TradeOne screens (www.angelone.in/trade/tradeone/…) count as logged in. Funds, holdings and positions are looked up there first, and a missing holdings page is logged.
- Dhan: Journal by Dhan opens without waiting for its slow page-load event. That wait timed out after 45 s and stopped the holdings download.

## 0.3.15

- Kotak: the overdraft appears under "Banking Accounts (INR)" as a negative balance. That is now read as Outstanding. The app opens the account to look for the available (withdrawable) amount and no longer clicks the Loans products menu.
- Dhan: after logging into Journal by Dhan, any Journal page showing holdings and an export control is accepted, and the Journal's Holdings link is tried. The page text is logged (digits masked) if it still isn't found.

## 0.3.14

- Zerodha/Dhan/Angel: after "Save & Open", the broker card shows the downloaded report's portfolio value and time when that is newer than the last login balance. Previously the older login figure always won.
- Dhan: Journal by Dhan has its own login now. The holdings download logs in there (mobile → OTP → PIN) instead of stalling on the login page. A login already on the dashboard (QR scanned, or done by hand) is recognised at once. The "login with mobile" switch is matched more loosely, and diagnostics reach the log.

## 0.3.13

- Kotak balance: click "View balance" to unmask the amounts (and open Loans if needed) before reading Withdrawable / Outstanding. On failure, the log lists the balance-related labels on the page with digits masked.

## 0.3.12

- Removed CAPTCHA auto-solving (no Anthropic API key or usage tracking) and the in-app OTP popup. You type the CAPTCHA in the bank window. OTPs come from Gmail/TOTP when available; otherwise a banner asks you to type the OTP in the bank window.
- Every bank and broker login (HDFC, ICICI, Axis, BoB, PNB, SBI, Kotak, YES, Dhan, mStock, Angel, Zerodha) now waits for you to finish the OTP in the browser before reading the balance. Without the popup they used to read it too early.
- Gmail sign-in dialog: Close/Cancel, Esc, and clear OK / Save & sign in / Reconnect buttons with inline errors.

## 0.3.11

- YES Bank: type the Login ID and password into the visible fields. The new Oracle JET login page has hidden autofill decoys (#username/#password) that the old selectors picked first, so the Login ID was never entered.
- Kotak: the login is now one screen. The CRN goes in #userName and the password in #credentialInputField (a masked text box), then "Secure login". The old two-step flow remains as a fallback.
- Kotak balance is read as a loan/overdraft: "Withdrawable: ₹x | Outstanding: ₹y". Kotak is left out of savings, FD, family minimum-balance and grand totals, and shows Avail / O/S chips.
- PNB: open the retail login form directly. The landing page's link opens a new tab that the automation never saw. Generic adapters now click a "Retail users" link only when the login form isn't already on screen.
- Market Watch page (sidebar → Tools): open and upcoming NSE mainboard IPOs (SME issues are left out on purpose) with category-wise subscription, unofficial GMP (ipowatch.in, can be switched off), a transparent APPLY / CONSIDER / AVOID / WAIT checklist and rough retail allotment odds.
- Upcoming bonus, rights and split ex-dates with the last day to buy (T+1), plus board meetings proposing bonus, rights or preferential issues.
- Shareholder-quota picks: NSE-detected shareholder reservations and a local watchlist (parent symbol, subsidiary IPO, RHP date) that tells you which parent share to buy in each demat and by when. Stored in `data/market.json`, outside the vault; does not sync.
- AU Bank: reload past the "Session Expired" login interstitial; recognise the new CAPTCHA refresh control; stop the direct `iposmart.au.bank.in` fallback (root is now a 404 and deep links reject without the netbanking hand-off) and report the hand-off error instead; look for the "Service Request" menu.

## 0.3.10

- Merge concurrent bank/broker balance observations per account when all other vault records match; preserve login history from both PCs.
- Use timestamp + UUID snapshot IDs and detect collisions in older timestamp-only snapshots instead of silently losing an upload.
- Reserve the vault during restore preparation and block manual sync during bank/broker operations, including logins that start during a network request.
- Keep changes made during keychain access or upload dirty for the next snapshot, using the live DB hash and document references captured with the snapshot.
- Store successful balance fetch times in millisecond UTC precision. Same-time observations use a deterministic tie-break; keep Windows clocks synchronized.
- Upgrade every Windows PC sharing the backup to 0.3.10 before concurrent use. Earlier builds cannot discover the new snapshot directory names. Existing snapshots and encrypted vault files remain readable.

## 0.3.9

- Faster R2 unlock: fetch the newest snapshot first and download older history in small batches.
- Protect documents referenced by remote or bucket-locked snapshots during cleanup.
- Carry encrypted Gmail setup and sign-in between PCs sharing the vault.
- Improve sync on lock/quit, conflict safety copies, restore publication retries, and backup status messages.
- List cloud-only snapshots in Restore and keep dialog actions visible while scrolling.
- Correct the vault cipher documentation to SQLite3MC ChaCha20-Poly1305 and explicitly preserve the existing format.
- Refuse incomplete document backups and restores; roll back a restore if saving its field key fails.
- Add an Electron test runner so encrypted database and restore tests run instead of being skipped.
