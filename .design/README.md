# Handoff: Finance Terminal — Personal Assets & Expenses Dashboard

## Overview
A private, single-user personal finance dashboard in NOK. The user pastes bank/credit-card statement rows (from online banking or copied PDF text), which are parsed, auto-categorized, and stored. The app tracks bank account balances, Nordnet share holdings (with bulk price-paste updates), an apartment value, computes net worth, and records a daily net-worth history. Deployment target: **Vercel**, with password protection. **Hard requirement: no personal names or addresses anywhere in the app, code, repo, or URLs.**

## About the Design Files
The bundled `Finance Terminal.dc.html` is a **design reference / working prototype created in HTML** — it shows the intended look, behavior, and complete client-side logic, but it is not production code to ship as-is. Recreate it in an appropriate framework. Recommended stack for this project (no existing codebase): **Next.js (App Router) + React, deployed on Vercel** — it gives you middleware for auth out of the box. All logic in the prototype is plain JS inside the file's `<script>` section and can be ported nearly 1:1.

## Fidelity
**High-fidelity.** Colors, typography, spacing, and copy are final. Recreate pixel-perfectly. The parsing, categorization, and state logic in the prototype is real and tested — port it, don't reinvent it.

## Architecture & Data Privacy (critical)
- **Local-first**: all financial data lives in the browser (`localStorage` in the prototype; keep localStorage or upgrade to IndexedDB). There is **no server database** and no API that transmits financial data. This is deliberate — keep it.
- **No PII**: never store, log, or render a name or address. Do not put identifying info in the repo name, page `<title>` metadata, or Vercel project name. Suggested title: "Portfolio / NOK".
- Storage keys used by the prototype: `pfd_data_v1` (JSON: `{tx, accounts, shares, apartment, history}`) and `pfd_pass_hash_v1` (SHA-256 hex of `'pfd:' + passcode`).

## Security (recommended for production)
Two layers:
1. **Server-side gate (primary)** — protect the whole deployment so the app never loads without auth:
   - Easiest: Vercel's built-in **Password Protection** (Pro plan), or
   - Free alternative: Next.js `middleware.ts` implementing HTTP Basic Auth against a `SITE_PASSWORD` environment variable (set in Vercel dashboard, never committed). Return `401` with `WWW-Authenticate: Basic` when missing/wrong.
2. **In-app passcode (secondary, already designed)** — the lock screen in the prototype: SHA-256-hashed passcode in localStorage, lock button in header. Keep it as a quick-lock on shared devices.

Optional hardening (recommended): encrypt the localStorage payload with AES-GCM using a key derived from the passcode via PBKDF2 (≥310k iterations) — then a stolen device/browser profile reveals nothing. Also add headers: `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a strict CSP. Disable Vercel analytics/telemetry if unwanted.

## Screens / Views
Single-page app, four tabs + lock screen. Max content width 1200px, centered, 20px side padding. Responsive: card grids use `repeat(auto-fit, minmax(300px,1fr))`; header wraps.

### 0. Lock screen
- Centered panel: 380px max width, background `#11161B`, border `1px solid #1E262E`, padding 36px 32px, no border radius (nothing in this design has rounded corners).
- Eyebrow `PORTFOLIO://NOK` — IBM Plex Mono 12px, letter-spacing 2px, color `#5C6B76`.
- Title "Set a passcode" (first run) / "Unlock" — 22px/600.
- Password input: mono font, letter-spacing 3px, bg `#0A0D10`, border `1px solid #2E3A44`.
- Submit button: full width, bg `#34D399`, text `#0A0D10`, mono 14px/600, labels `SET & UNLOCK` / `UNLOCK`. Enter key submits.
- Error text `#F0716E` mono 13px ("Min 4 characters" / "Wrong passcode").
- Footer note (12px `#5C6B76`): "All data is stored only in this browser. Nothing is sent to a server. No names or addresses are stored anywhere."

### 1. Overview
- Header row: eyebrow `NET WORTH (ASSETS)` + net worth figure — IBM Plex Mono 44px/600. If everything is empty, a dashed "Load sample data →" ghost button appears on the right.
- **Allocation bar**: 10px-tall full-width stacked bar; segments Bank `#34D399` (accent), Shares `#5EAAD3`, Property `#B7935B`; legend beneath with 9px square dot, name (13px `#7D8890`), value (mono 13px), percent (mono 12px `#5C6B76`; show `<1%` for nonzero slices under 1%).
- **Net worth history panel** (full width): header `NET WORTH HISTORY` + total change since first snapshot (mono 14px/600; accent if ≥0, `#F0716E` if negative). SVG line chart, 150px tall, `viewBox 0 0 600 170`, `preserveAspectRatio:none`: area fill = accent at 10% opacity, 2px accent polyline. High/low value labels above, first/last date labels (dd.mm.yy) below. Empty state text explains snapshots are saved automatically each day data changes; chart appears at ≥2 snapshots.
- **Two-column grid** (auto-fit 300px): 
  - "SPENDING · LAST 6 MONTHS" — vertical bar chart, 130px tall, bars `#2E3A44` except current month = accent; value labels above in `k` (thousands, mono 10px), 3-letter month labels below.
  - "RECENT TRANSACTIONS" — last 8: date (dd.mm., mono 11px `#5C6B76`), description (13px, ellipsis), amount right-aligned (mono 13px; positive = accent with `+`, negative = `#E6EDF3` with `−`; format `−1 234,56`).

### 2. Transactions
- Month navigator: `‹` / `›` buttons (34px square, `#11161B` bg, `#2E3A44` border) around "Jul 2026" (mono 16px/600).
- KPI row: SPENT, IN (accent), VS PREV MONTH (percent change; red `#F0716E` if up, accent if down, `—` if unavailable). Eyebrows mono 10px letter-spacing 2px; values mono 20px/600.
- "BY CATEGORY" panel: horizontal bars — grid `110px 1fr 90px`; 14px track `#0A0D10`, fill accent at 0.85 opacity, width proportional to max category; amount right-aligned.
- Filter input (max 400px) filters by text/account/category.
- Transaction table (panel with row dividers `#161C22`): grid `76px minmax(140px,1fr) minmax(110px,150px) 130px 110px 30px` — date, description, account (mono 11px `#5C6B76`), **category `<select>`** (editable, persists), amount, `×` delete (color `#3A4650`, hover `#F0716E`).

### 3. Import
- Panel "PASTE TRANSACTIONS": explainer copy (works with Sparebanken Møre & Trumf exports; for PDFs: open, select-all, copy, paste), account `<select>` (target account), 10-row mono textarea, green `PARSE` button.
- Preview panel (appears after parse): summary `PREVIEW · N PARSED · M NEW`, "Flip all signs ±" ghost button (for statements exporting expenses as positive; re-categorizes after flip), scrollable row list (max 340px) — date, desc, editable category select, amount, `DUPE` tag (amber `#B7935B`, row at 45% opacity) for rows already imported, `×` remove. Green `IMPORT M TRANSACTIONS` button imports only non-dupes. Success message in accent mono.

### 4. Assets
- **BANK ACCOUNTS** panel: rows of name input + right-aligned mono balance input + `×`; panel-header total; dashed "+ Add account" button. Defaults seeded on first run: SBM Checking, SBM Savings, SBM Credit Card, Trumf Visa (credit balances entered as negative).
- **SHARES (NORDNET)** panel: column headers TICKER/NAME/QTY/PRICE/VALUE (mono 10px), grid `110px 1fr 90px 110px 110px 30px`; ticker auto-uppercases; value = qty × price computed; total in header; "+ Add holding". **Bulk price update**: single-line input parsing `TICKER 342,50` pairs (regex `([A-Za-z0-9.\-]+)[\s:=]+(-?[\d.,]+)` globally), "Update" applies to matching tickers.
- **PROPERTY** panel: one row — "Apartment — estimated market value" + mono input.
- **Danger zone**: bordered `#33231F` strip; `RESET ALL DATA` button (border `#6B3A36`, text `#F0716E`) — first click arms ("CLICK AGAIN TO CONFIRM"), second click clears both storage keys and reloads.

## Interactions & Behavior
- Header: sticky, bg `#0D1114`, bottom border `#1E262E`. Tabs are mono 13px buttons; active = text `#E6EDF3` + 2px bottom border in accent; inactive `#5C6B76`. `LOCK` ghost button at right (hover: accent border/text).
- All numeric asset fields accept free text; parse Norwegian formats: strip spaces/`kr`, treat `.` as thousands separator when a `,` is present, `,` as decimal.
- Number display: space thousands separators, `,` decimals, minus as `−` (U+2212), currency as trailing ` kr` (rounded) for totals; signed two-decimal amounts for transactions.
- **Statement parser** (port verbatim from prototype): per line — find a date (`dd.mm.yyyy`, `dd/mm/yyyy`, `dd-mm-yyyy`, or `yyyy-mm-dd`); skip lines without one; strip all dates; match amounts (`-?1 234,56` / `-?123,45` / `-?123.45`); take the **last** amount on the line as the transaction amount; remaining text (amounts stripped, whitespace collapsed, edge punctuation trimmed) is the description.
- **Auto-categorization**: keyword regex list over description (Norwegian merchants — REMA/KIWI/Coop→Groceries; Ruter/Esso/EasyPark→Transport; Foodora/Wolt→Dining; Klarna/Elkjøp→Shopping; Netflix/Spotify→Subscriptions; strøm/Telenor/forsikring→Bills; husleie/boliglån→Housing; apotek→Health; Vinmonopolet/SATS→Leisure; lønn/utbytte→Income; overføring→Transfer); fallback: positive→Income, negative→Other. Full list in the prototype (`RULES`). Categories: Groceries, Transport, Dining, Shopping, Subscriptions, Bills, Housing, Health, Leisure, Income, Transfer, Other.
- **Dupe detection**: key `date|amount|lowercased description` against existing transactions.
- **Net-worth snapshots**: on every persisted change, upsert today's `{date, net, bank, shares, property}` into history (one entry per day), skipping while net worth is 0 and history empty.
- No animations except a 0.3s fade-in on the lock panel. No hover transitions beyond color changes.

## State Management
Single store (React state + localStorage sync):
- `locked`, `setupMode`, `passInput`, `passError`
- `view` ('overview'|'transactions'|'import'|'assets'), `month` ('YYYY-MM'), `filter`
- `tx: {id, date(ISO), desc, amount, category, account}[]`
- `accounts: {id, name, balance(string)}[]` · `shares: {id, ticker, name, qty(string), price(string)}[]` · `apartment(string)`
- `history: {date, net, bank, shares, property}[]`
- Import: `importText`, `importAccount`, `preview`, `importMsg`; Assets: `priceText`, `resetArmed`
Persist `{tx, accounts, shares, apartment, history}` on every mutation.

## Design Tokens
- **Colors**: page bg `#0A0D10`; panel `#11161B`; header `#0D1114`; borders `#1E262E` (panels), `#2E3A44` (inputs/buttons), row divider `#161C22`; text `#E6EDF3`, secondary `#AEB9C2`, muted `#7D8890`, faint `#5C6B76`, disabled `#3A4650`; accent (tweakable) `#34D399` (alts: `#5EEAD4`, `#7DD3FC`, `#F0B429`); negative/danger `#F0716E`; shares blue `#5EAAD3`; property amber `#B7935B`; danger borders `#33231F`/`#6B3A36`.
- **Typography**: IBM Plex Sans (UI text) + IBM Plex Mono (all numbers, labels, eyebrows, buttons). Eyebrows: mono 10–12px, letter-spacing 2px, uppercase. Body 13px; net worth 44px/600; KPIs 20px/600.
- **Shape**: zero border radius everywhere. No shadows. 1px borders only.
- **Spacing**: panel padding 20px; section gaps 20–28px; row padding 9px 16px; grid gaps 10–16px.

## Assets
None — no images or icon fonts. The only graphics are the CSS allocation/spending bars and the inline SVG net-worth line chart. Fonts from Google Fonts (IBM Plex Sans 400–700, IBM Plex Mono 400–600) — self-host them in production to avoid third-party requests.

## Files
- `Finance Terminal.dc.html` — the complete prototype: full template (inline styles) + all logic (parser, categorizer, formatters, snapshot logic) in the `<script>` block. Treat its JS as the reference implementation.

## Deployment checklist (Vercel)
1. Next.js app, static/client-only (no API routes needed).
2. Add auth middleware (or enable Vercel Password Protection). Password only via env var.
3. Security headers via `next.config.js`.
4. Self-host fonts.
5. Verify: view-source and network tab contain no financial data, no PII; app unreachable without password.
