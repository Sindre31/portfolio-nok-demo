# Portfolio / NOK — public demo

> This is a public demo fork of the private `portfolio-nok` app. It runs with
> `NEXT_PUBLIC_DEMO=true`, which (a) skips the Basic Auth gate in
> `middleware.ts` and (b) seeds first-run setup with the same fictional
> sample dataset as the in-app "Load demo data" button — no real financial
> data has ever touched this deployment or repo. See "Architecture &
> privacy" below: everything is still local-first, browser-only storage,
> so whatever a visitor types in stays in their own browser too.

A private, single-user personal finance dashboard in NOK. Paste bank/credit-card
statement rows (or load a CSV/text export file), get them parsed,
auto-categorized (built-in rules plus rules learned from your corrections) and
stored; track bank account balances (each stamped with its last update, with a
stale warning after 30 days), share and fund holdings (with optional cost
basis for unrealized P/L), an apartment value (manual or SSB-index-estimated by region
and dwelling type), liabilities (optional interest rate for monthly cost,
optional monthly payment for a payoff estimate with total interest), true net
worth with daily history (compacted to weekly points after 90 days), and a
12-month expenses overview (cash flow in vs out, savings rate, bank runway,
per category with optional monthly budgets — including a mid-month "on pace
for" projection — year-over-year change, recurring costs, top merchants).
Transfers between own accounts are excluded from all income/spend aggregates,
so moving money to savings doesn't count as spending. Typing in the
transaction filter searches across all months, and the net worth chart has
3M/1Y/ALL ranges with touch support. Transactions can be added manually (for
cash expenses) and edited in place — click a row's date, text or amount; once
data spans multiple years, the Expenses tab adds a per-year in/out/saved/rate
summary.
Transactions can be exported as plaintext CSV for spreadsheets (deliberately
unencrypted — the encrypted backup is separate). The app auto-locks after 10
minutes of inactivity, and is installable as a PWA with a service-worker
cached app shell — it opens and works fully offline (which on iOS also exempts
its storage from Safari's 7-day eviction). The two API lookups are never
cached and stay live-only.

Built from the design handoff in `.design/` — the bundled prototype HTML is the
reference implementation for all parsing, categorization and formatting logic.

## Architecture & privacy

- **Local-first**: all financial data lives in the browser (`localStorage`).
  There is no server database and no API that transmits financial data.
- **Two deliberate external lookups**, both proxied through same-origin API
  routes (gated by the same Basic Auth, so the browser still talks only to
  this origin): `/api/quotes` looks up last prices on Nordnet's public search
  API — stocks by ticker symbol, funds by fund name; only those strings are
  sent, never quantities or balances — and
  `/api/house-index` fetches SSB table 07221 (house price index), which
  carries no user data at all. Both run only when their buttons are clicked
  in the Assets tab. The index is stored inside the encrypted payload, so the
  apartment estimate (purchase price × index ratio) recomputes offline.
- **Minimal PII**: no names are stored, logged or rendered anywhere — not in
  the app, the repo, page metadata, or deployment URLs. One exception, opted
  into by typing it: the apartment address, kept only inside the encrypted
  payload and sent (as a bare string, server-side, with nothing attached) to
  Kartverket's public address API when refreshing the house price index, to
  pick the right regional SSB series.
- **Encrypted at rest**: the localStorage payload (`pfd_data_v1`) is encrypted
  with AES-GCM under a key derived from the in-app passcode via PBKDF2
  (310k iterations, SHA-256). Passcode verification uses a salted PBKDF2
  verifier (`pfd_pass_v2`) derived from the same PBKDF2 run as the encryption
  key — there is no fast-hash shortcut for offline brute force. (Pre-existing
  installs with the old plain SHA-256 hash, `pfd_pass_hash_v1`, are migrated
  automatically at the next unlock.) A stolen device/browser profile reveals
  nothing without the passcode. Forgetting the passcode means the data is
  gone — reset from the Assets tab.
- **Backup/restore**: browser storage is fragile (clearing site data wipes it;
  Safari evicts it after 7 days without a visit). The Assets tab can download
  an encrypted backup file — the AES-GCM payload plus the PBKDF2 verifier,
  never plaintext — and restore from one; the first-run lock screen also
  offers restore for a new device. A restored backup opens with the passcode
  it was created under. The Overview tab warns when the last backup is missing
  or more than 14 days old.

## Security layers

1. **Server-side gate** — `middleware.ts` implements HTTP Basic Auth against
   the `SITE_PASSWORD` environment variable and fails closed (401 when the
   variable is unset). The app never loads without it. Only the PWA manifest
   and app icons are exempt: browsers fetch the manifest without credentials
   during install, and those files carry static branding, never user data.
2. **In-app passcode** — lock screen whose passcode keys the AES-GCM
   encryption of the data payload. Use the LOCK button as a quick-lock on
   shared devices: locking (manual or auto) drops both the key and the
   decrypted data from memory. The passcode can be changed in place from the
   Assets tab — the payload is re-encrypted under a fresh salt (backup files
   made earlier still open with the passcode they were created under).
3. Security headers via `next.config.mjs`: `X-Frame-Options: DENY`,
   `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, strict CSP.
4. Fonts (IBM Plex Sans/Mono) are self-hosted via `next/font` — no third-party
   requests at runtime.

## Development

```bash
npm install
npm run dev
npm test     # vitest — statement parsing, categorization, formatting, crypto
npm run e2e  # builds, serves on :3111 and drives system Chrome through the
             # full flow: setup, import, dedup, budgets, backup nudge, unlock,
             # passcode change, debt payoff, manual entry, inline edit,
             # offline shell
```

`SITE_PASSWORD` for local dev comes from `.env.local` (gitignored, default `dev`).
Log in with any username and that password.

## Deployment (Vercel)

1. Set `SITE_PASSWORD` in Project Settings → Environment Variables **before**
   the first deploy.
2. Deploy. The only API routes are the two lookup proxies above; all
   financial data stays client-side.
3. Verify: the app is unreachable without the password, and view-source /
   network tab contain no financial data and no PII.
