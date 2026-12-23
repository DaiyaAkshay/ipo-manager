# Decisions

## 2026-10-02 — v0.3.9 integration and recovery checks

Combine `claude/backup-audit` at `69d2697` and `claude/fix-cipher-docs` at
`4527640` on the v0.3.8 base (`29c1cee`). The unrelated remove-captcha branch
is outside this release.

Preserve SQLite3MC's existing ChaCha20 vault format; the earlier SQLCipher
description was incorrect. Compatibility tests open a vault created with the
old pragmas and reject opening the new vault as SQLCipher.

Run `npm run test:native` on Windows to use Electron's Node ABI. Plain `npm test`
skips the encrypted SQLite tests because its native module targets Electron.
Use an ESM Vitest configuration for compatibility with Electron's Node runtime.
Recovery fixtures initialize the field key as normal app setup does, load the
Gmail dependency graph before timing operations, and always close the database
before deleting temporary synthetic vaults. Existing assertions are retained.

An absent document now stops backup publication/download/restore. A failed
Credential Manager write belongs inside database restore rollback. These checks
prevent success being reported for an incomplete or unusable recovered vault.

R2 is still a synchronization target: pruning can propagate, and the optional
mirror also follows pruning. Keep an independently retained offline copy and
protect recent objects with a bucket lock. Filenames and host metadata remain
plaintext. Live R2 credentials, live Gmail accounts and real banking data are
outside release verification; tests use synthetic data and an in-memory store.

## 2026-10-02 — v0.3.10 Windows device sync

Automatically merge only balance observations and append-only login history.
Before merging, compare the schema and all other table rows (including encrypted
credential bytes, documents, bids, portfolio reports and account identities).
Exclude balance/value timestamps and the audit log's local integer sequence.
Require matching KDF metadata, matching decrypted field keys and the remote
snapshot's SHA-256. Any difference falls back to the existing conflict choice.
This prevents independent integer account IDs from joining unrelated accounts.
No account additions, deletions or credential edits are merged automatically.

Balances use the newest successful fetch timestamp per account; retain the
value and timestamp together. New fetches use UTC ISO milliseconds. Equal-time
observations use a deterministic lexical value tie-break so both PCs converge;
that tie-break does not establish which fetch actually happened last. Keep PC
clocks synchronized. Null/failed reads do not erase a successful observation.
Audit history is a union by content with maximum multiplicity, ignoring locally
allocated IDs. Identical attempts from separate PCs at the same timestamp can
be indistinguishable. Audit deletion is not supported as a merged operation.
The merge transaction leaves the live DB open, then snapshots the union with
both histories in its lineage. A renderer reload uses the existing auto-sync
event. Upload failures retain the union locally and show the retry error.

Use timestamp + random UUID snapshot directory IDs to avoid simultaneous
writers claiming the same identity even with identical or skewed clocks.
Continue to read timestamp-only IDs and keep the encrypted DB, manifest and
root metadata format at version 1. Release version 0.3.10 and its changelog
record the naming contract change. Mixed 0.3.9/0.3.10 writers are unsafe: upgrade
all Windows PCs before resuming shared use. Android viewer compatibility with
new names is outside this Windows-only change.

Before trusting an existing remote ID, compare manifest bytes. Cache the
verification against local manifest SHA-256 and remote listing size/time to
avoid fetching every known manifest on every pass. Legacy identity collisions
stop replication while preserving both copies; they need manual recovery,
not a silent overwrite. The guard does not repair a lost upload from an older
build retroactively.

Reserve vault replacement synchronously before any asynchronous restore
preparation. A bank/broker operation reserves automation before its first DB
read or credential decryption. New logins cannot enter an ongoing restore,
and restores cannot enter an ongoing login. Recheck automation after network
preflight: the state can change while an R2 request is pending. This also covers
portfolio downloads and AU bid preparation/submission. Automatic sync defers;
manual sync returns an actionable wait message.

Offline edits remain local and reconcile after reconnect/unlock. Normal pushes
still settle for 90 seconds with a 30-second polling interval. A concurrent
balance merge publishes immediately after discovery. Shutdown can defer a
conflict until next unlock rather than swap a vault while closing. This is
eventual synchronization, not a live shared bank session or transaction system.

Verification uses synthetic encrypted vaults and an in-memory R2 transport.
Live banking portals, customer data, a real R2 bucket and physical multi-PC
network timing are not used by these tests.

Capture the live DB hash and document references synchronously with VACUUM,
before keychain/network awaits. The baseline of an uploaded snapshot must not
include edits that arrived during its upload; those edits remain dirty and
upload in the next pass. A regression test writes a second account balance
inside the object-store upload and verifies delivery in a later snapshot.

## 2026-10-03 — v0.3.10 release validation

109 tests pass under Electron's native runtime, with no skips. TypeScript
passes and the production bundle/Windows NSIS build succeed. The packaged
version is 0.3.10; compiled main, preload and renderer hashes match the ASAR.
A fresh synthetic profile displays the master-password screen. The updater's
SHA-512 and size match the rebuilt installer. Existing build notices about the
AI usage import/chunk size, default icon and absent signing certificate remain.
No live vault was opened or modified. Installer installation on a real profile,
live R2/Gmail/banking integration and physical multi-PC timing are not verified.

## 2026-10-08 — Bank login check; Kotak as a loan account

Every bank login page was opened without signing in. YES and PNB were also
loaded in the app's own Chrome launch setup. YES serves a blank page to
bundled Playwright Chromium, but the installed-Chrome setup gets the form.
Changes:

- YES (Oracle JET): visible `input[name=username]` / `input[name=password]`.
  The hidden decoys `#username` / `#password` (class `hide`) come first in the
  DOM. The new locators were checked live with dummy values, without
  submitting.
- Kotak: `#userName` is now the CRN box and `#credentialInputField` the
  password box (masked `type=text`). The 2026-10-03 log shows the 11-character
  CRN in the password box. "Secure login" stayed disabled with dummy values;
  if real values also leave it disabled, the adapter presses Enter.
- PNB: the direct `iretail.pnb.bank.in` login URL. The landing link uses
  `target=_blank`.
- HDFC, ICICI, Axis, BoB and SBI (YONO) selectors still match their live
  pages. Nothing past the first screen was checked for any bank.

Kotak accounts are treated as loan/overdraft accounts on the owner's
instruction (`LOAN_BANK_CODES` in Dashboard.tsx). The logged-in Kotak page has
not been seen. `automation/kotakLoan.ts` accepts common labels (Withdrawable,
Available Limit, Drawing Power / Outstanding, Principal Outstanding, Utilised)
and logs the page's label lines with digits masked when a value is missing.

## 2026-10-07 — Market Watch and AU IPO Smart hand-off

AU IPO Smart (`iposmart.au.bank.in`, page title "Easba") now only opens from
the netbanking hand-off. Checked live without logging in: the bare host
returns 404 and `/ipo-onnet-aub/` redirects to
`error-view?key=NOT_VALID_HDR_PAYLOAD_MSG`. The direct-URL fallback is removed
and that error page is reported as a hand-off failure. When the menu path
fails, the visible dashboard controls are written to `automation.log` so the
labels can be updated from a real run. The post-login menu and bid form were
not seen in this change; they need one live run by the owner.

Market data comes from public NSE JSON (`ipo-current-issue`,
`all-upcoming-issues`, `ipo-detail`, `corporates-corporateActions`,
`corporate-board-meetings`). They answered without cookies on 2026-10-07;
`quote-equity` did not (403), so no live prices are shown. NSE reports
`0.00` times for a category with nothing offered; that is treated as unknown,
and the total subscription is taken from `ipo-current-issue.noOfTime`.

SME issues are excluded: the owner does not bid in them.

GMP is unofficial and comes from the ipowatch.in GMP table. It is on by
default and can be turned off in the page. All scoring lives in the pure
`market/intel.ts` with fixed point rules listed in its comment. Verdicts show
their reasons and are a checklist, not advice. "Preferential allotment" in
the request is read as the IPO shareholder reservation, which retail
investors can use by holding the parent's shares on the RHP date. Real SEBI
preferential issues go to named allottees, so they appear only as
board-meeting signals. The quota watchlist holds symbols only and is stored
in `data/market.json`, outside the encrypted vault. This avoids a schema
migration that the Android viewer would also need.

## 2026-10-08 — v0.3.12: no CAPTCHA solving, no OTP popup

The owner does not want to pay for CAPTCHA solving, so `claude/remove-captcha`
is merged. The popup used to block `fetchOtp` until the OTP was typed. Without
it, every non-AU adapter returned at once and the balance was read before
login finished. `manualStep.otpOrManual()` replaces the direct calls. It
returns the Gmail/TOTP code, or waits until the OTP box is gone (brokers:
until the page stops mentioning "OTP") and returns null. Shoonya still calls
`fetchOtp` directly because its code needs the value; use a TOTP secret
there. `codex/backup-review` and `codex/device-sync-audit` were not merged.
They are Codex audit notes, and the device-sync test they carry is an older
copy of the one fixed in v0.3.10.

## 2026-12-16 — AU: Cloudflare bot detection; normal-Chrome hand-off; Holdings & Funds

On 2026-12-14 the AU login stopped filling the password ("Could not find
password field"). AU moved to Angular Material MDC, so the class is now
`mat-mdc-input-element` and the old `input.mat-input-element[class*=passwordMa]`
matched nothing. The fields are now found by `formcontrolname` (`userid`,
`passwd`, `captchaval`) with `:visible`, because a hidden duplicate password
input exists. The new code was checked on the live page in the app's Chrome
setup with dummy values, without submitting.

AU now loads Cloudflare's challenge platform (`/cdn-cgi/challenge-platform`).
The owner reported that after an automated login the dashboard shows but
menus and tiles do nothing, while a normal Chrome works. The app does not try
to hide its automation from a bank's security checks: that would mean
defeating the bank's control. Instead, `automation/manualChrome.ts` opens the
bank in plain Chrome, with no Playwright, no remote debugging and a separate
`browser-profiles/MANUAL-BANK-<code>-<member>` profile. The UI shows copy
buttons for the login details, and the clipboard auto-clears passwords after
45 s. Automated login + balance fetch stay as they are.

Holdings & Funds reads data the dashboard already has: holdings from
`latestBrokerPortfolio` (newer of report vs login balance) and funds from
the balance string. The include/exclude choice is per-PC (localStorage) and
does not sync.

The owner reported that new members have no PAN/Aadhaar input. The Add/Edit
Member form in both the code and the installed 0.3.17 bundle has both fields.
This was checked in a renderer harness and by inspecting `app.asar`. It is
not changed here; a screenshot is pending.

## 2026-12-16 — Chrome hand-off removed (0.3.19)

The owner asked to remove the Chrome button. `automation/manualChrome.ts`, the
`bank:openInChrome` IPC and the copy-details popup are gone. AU's Cloudflare
bot detection is unchanged: the automated window still logs in and fetches
the balance. For anything after that, the owner uses their own Chrome. The
app still does not try to evade the bank's detection.
## 2026-12-17 — UI audit (0.3.22)

The owner chose 15 of 16 audit points; masking PAN/Aadhaar in the member card
was declined. The audit used a renderer harness with synthetic data at
1024/1366/1920 px. Not done here: real-vault data and the Electron window
itself.

- "Overall" subtracts Kotak outstanding. It does not add Kotak's available
  limit, which is credit, not money.
- The stale threshold is 3 days for banks and brokers (was 15 days, banks
  only).
- The ₹15,000 AU IPO flag is an estimate of one mainboard lot. It only flags
  and never blocks.
- The narrow (<1100 px) layout had a pre-existing sizing loop
  (`max-content` grid around 100%-wide tables); it is fixed as part of item 1.

## 2026-12-23 — Livelier dashboard (0.3.27)

The owner chose all 14 suggested audio-visual features.

- **Balance history comes from `audit_log`, not a new table.** The sync merge
  (`backup/balanceMerge.ts`) needs every table except `audit_log` to match
  between PCs, and merges `audit_log` rows by content. Each successful login
  already writes its balance there. So trends and "since yesterday" need no
  schema change, work on past data, and agree on every synced PC. A PC on an
  older version is not affected.
- **An account with no reading yet at some past date borrows its first later
  reading for that date.** Otherwise adding an account would look like a gain.
  A borrowed reading carries no time, so it can never outrank a real one.
- **A broker's portfolio figure is the newest report that has figures.** The
  dashboard and the history share one SQL definition (`db/portfolioSql.ts`).
  A saved file the app cannot read is skipped, figure and time alike.
- **Sounds are off by default**, and are synthesised (no audio files, no
  service). The unlock chime from 0.2.0 stays on. At 0% volume it is silent too.
- **Look and sound settings are per PC** (localStorage; desktop alerts in
  `data/ui-prefs.json`, because the main process needs that one while the vault
  is locked). They are not synced and hold nothing secret.
- **"Your turn" notifications name the bank and the step, never the member**,
  because Windows can show them on the lock screen.
- **All motion stops** when Windows "Animation effects" is off or Motion is set
  to Reduced. A new animation must be added to both reduced-motion lists in
  `fx/fx.css`.
- **Alert text is read away from the bank page** (Windows notification, app
  window), so it names the window and never says "here" or "this window". The
  banner on the page keeps its own text (`showPageHint`, last argument).
- Checked before release: the built app, run end to end against a fake ICICI
  page (alert, OTP, balance, totals, themes, lock screen), and the Dhan/Angel
  waiting in Chrome against fake copies of those pages. Not checked: how the
  sounds, the Windows notification and the taskbar flash come across on the
  owner's PC, and the live bank and broker pages.
- To run the app safely for a test, a separate data folder is not enough: the
  field key and the Gmail token sit in Windows Credential Manager under one
  fixed name, shared by every profile. `scripts/e2e/run.cjs` replaces `keytar`
  with an in-memory stand-in, uses temporary folders and answers for the bank
  itself. Start from that script; never run a test copy without it.
