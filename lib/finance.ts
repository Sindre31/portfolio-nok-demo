// Pure domain logic, ported verbatim from the design prototype
// (.design/Finance Terminal.dc.html) — treat that file as the reference.

export interface Tx {
  id: string;
  date: string; // ISO yyyy-mm-dd
  desc: string;
  amount: number;
  category: string;
  account: string;
}

export interface Account {
  id: string;
  name: string;
  balance: string;
  updated?: string; // ISO date the balance was last edited; absent on old data
}

export interface Share {
  id: string;
  ticker: string; // stock ticker symbol, or fund name for funds (Nordnet lookup key)
  name: string;
  qty: string;
  price: string;
  cost: string; // average purchase price per share; optional, enables P/L
}

export interface Debt {
  id: string;
  name: string;
  balance: string; // amount owed; sign-insensitive
  rate: string; // nominal annual interest %; optional, enables cost/mo
  payment: string; // monthly payment; optional, enables payoff estimate
}

// User-defined category rule: exact match on the normalized description,
// created by changing a category in the Transactions tab. Checked before the
// built-in regex rules.
export interface CatRule {
  match: string; // normDesc() of the merchant text
  category: string;
}

export interface Snapshot {
  date: string;
  net: number;
  bank: number;
  shares: number;
  property: number;
  debt?: number; // absent in snapshots from before liabilities existed
}

export interface ApartmentBuy {
  price: string; // purchase price, Norwegian format
  year: string; // purchase year, e.g. '2019'
  sqm: string; // size in m²
  address: string; // used only to pick the regional SSB index series
  type: string; // SSB dwelling type code, see BOLIGTYPER
}

// SSB 07221 dwelling type series.
export const BOLIGTYPER: Record<string, string> = {
  '00': 'Alle boligtyper',
  '01': 'Enebolig',
  '02': 'Småhus',
  '03': 'Blokkleilighet',
};

// SSB table 07221 (Prisindeks for brukte boliger) — yearly averages plus the
// latest quarter, fetched via /api/house-index and stored inside the
// encrypted payload so the estimate recomputes offline. `region` says which
// of the table's series was used (resolved from the address when given).
export interface HouseIndex {
  years: Record<string, number>;
  latest: { period: string; index: number };
  fetched: string; // ISO date of the fetch
  region?: { code: string; label: string };
  boligtype?: { code: string; label: string };
}

// SSB 07221 region series, keyed by the table's own codes.
export const SSB_REGIONS: Record<string, string> = {
  TOTAL: 'Hele landet',
  '001': 'Oslo med Bærum',
  '002': 'Stavanger',
  '003': 'Bergen',
  '004': 'Trondheim',
  '005': 'Akershus uten Bærum',
  '006': 'Østfold, Buskerud, Vestfold og Telemark',
  '007': 'Innlandet',
  '008': 'Agder og Rogaland uten Stavanger',
  '009': 'Møre og Romsdal og Vestland uten Bergen',
  '010': 'Trøndelag uten Trondheim',
  '011': 'Nord-Norge',
};

// Municipality number (2024 series, as returned by Kartverket) → SSB region.
// The four big cities have their own series; everything else maps by county
// (the first two digits).
export function ssbRegionForKommune(kommunenummer: string): { code: string; label: string } {
  const nr = (kommunenummer || '').padStart(4, '0');
  const city: Record<string, string> = { '0301': '001', '3201': '001', '1103': '002', '4601': '003', '5001': '004' };
  const county: Record<string, string> = {
    '32': '005', // Akershus (Bærum handled above)
    '31': '006', // Østfold
    '33': '006', // Buskerud
    '39': '006', // Vestfold
    '40': '006', // Telemark
    '34': '007', // Innlandet
    '42': '008', // Agder
    '11': '008', // Rogaland (Stavanger handled above)
    '46': '009', // Vestland (Bergen handled above)
    '15': '009', // Møre og Romsdal
    '50': '010', // Trøndelag (Trondheim handled above)
    '18': '011', // Nordland
    '55': '011', // Troms
    '56': '011', // Finnmark
  };
  const code = city[nr] || county[nr.slice(0, 2)] || 'TOTAL';
  return { code, label: SSB_REGIONS[code] };
}

export interface Data {
  tx: Tx[];
  accounts: Account[];
  shares: Share[];
  debts: Debt[];
  catRules: CatRule[];
  apartment: string; // manual market value — overrides the index estimate
  apartmentBuy: ApartmentBuy;
  houseIndex: HouseIndex | null;
  history: Snapshot[];
  budgets: Record<string, string>; // category → monthly budget, Norwegian number format
  lastBackup: string; // ISO date of the last encrypted backup export; '' = never
  lastQuotes: string; // ISO date share prices were last fetched from Nordnet; '' = never
}

export interface ParsedLine {
  date: string;
  desc: string;
  amount: number;
}

export const CATS = [
  'Groceries',
  'Transport',
  'Dining',
  'Shopping',
  'Subscriptions',
  'Bills',
  'Housing',
  'Health',
  'Leisure',
  'Income',
  'Transfer',
  'Other',
];

export const RULES: Array<[RegExp, string]> = [
  [/rema|kiwi|coop|extra |bunnpris|meny|matkroken|joker |oda\.|dagligvar/i, 'Groceries'],
  [/ruter|fram |vy\b|flytoget|widerøe|circle k|esso|shell|uno-x|bensin|drivstoff|parkering|easypark|autopass|bomring|ferje|taxi|bolt\b|uber/i, 'Transport'],
  [/restaurant|kafe|café|cafe|kaffe|espresso|mcdonald|burger|pizza|sushi|peppes|egon |foodora|wolt|bakeri|bakehuset|starbucks/i, 'Dining'],
  [/klarna|zalando|h&m|hennes|ikea|elkjøp|elkjop|power |komplett|jula|clas ohlson|xxl|intersport|vinted|amazon|nille|europris/i, 'Shopping'],
  [/netflix|spotify|hbo|viaplay|disney|apple\.com|itunes|google \*|youtube|storytel|podimo|playstation|steam|onlyfans|patreon/i, 'Subscriptions'],
  [/strøm|strom|tafjord|tibber|fjordkraft|telenor|telia|ice\b|forsikring|gjensidige|tryg\b|fremtind|kommune|renovasjon|lisens/i, 'Bills'],
  [/husleie|felleskost|boliglån|boliglan|avdrag|renter |lån |obos/i, 'Housing'],
  [/apotek|vitusapotek|boots |lege|tannlege|sykehus|fysio|optiker/i, 'Health'],
  [/kino|vinmonopol|sats\b|elixia|trening|konsert|billett|teater|museum/i, 'Leisure'],
  [/lønn|lonn|salary|feriepenger|skatteetaten|utbytte|dividend/i, 'Income'],
  [/overføring|overforing|egen konto|nettgiro|sparing/i, 'Transfer'],
];

// Norwegian number parsing: strip spaces/'kr', '.' is a thousands separator
// when a ',' is present, ',' is the decimal separator.
export function num(s: unknown): number {
  if (typeof s === 'number') return s;
  if (!s) return 0;
  let t = String(s).replace(/[\s\u00a0kr]/gi, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n;
}

// Rounded totals: space thousands, U+2212 minus, trailing " kr".
export function fmtKr(n: number): string {
  const r = Math.round(n);
  const s = Math.abs(r)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (r < 0 ? '−' : '') + s + ' kr';
}

// Signed two-decimal transaction amounts: "−1 234,56" / "+432,50".
export function fmtAmt(n: number): string {
  const s = Math.abs(n)
    .toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (n < 0 ? '−' : '+') + s;
}

export function fmtDate(iso: string): string {
  return iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.';
}

// dd.mm.yy — used for chart axis labels and import preview rows.
export function fmtDateShort(iso: string): string {
  return iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(2, 4);
}

export function monthLabel(key: string): string {
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return M[parseInt(key.slice(5, 7), 10) - 1] + ' ' + key.slice(0, 4);
}

// 'yyyy-mm' key arithmetic.
export function shiftMonthKey(key: string, delta: number): string {
  let y = parseInt(key.slice(0, 4), 10);
  let m = parseInt(key.slice(5, 7), 10) + delta;
  while (m < 1) {
    m += 12;
    y--;
  }
  while (m > 12) {
    m -= 12;
    y++;
  }
  return y + '-' + String(m).padStart(2, '0');
}

export function monthsEndingAt(key: string, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(shiftMonthKey(key, -i));
  return out;
}

export function categorize(desc: string, amount: number): string {
  for (const [re, cat] of RULES) if (re.test(desc)) return cat;
  return amount > 0 ? 'Income' : 'Other';
}

export function normDesc(s: string): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// User rules (exact normalized-description match) beat the built-in regexes.
export function categorizeWith(rules: CatRule[], desc: string, amount: number): string {
  const n = normDesc(desc);
  for (const r of rules || []) if (r.match === n) return r.category;
  return categorize(desc, amount);
}

export function debtsTotal(debts: Debt[]): number {
  return (debts || []).reduce((s, d) => s + Math.abs(num(d.balance)), 0);
}

// Monthly interest cost of the debts at their nominal annual rates; debts
// without a rate contribute nothing.
export function debtsMonthlyInterest(debts: Debt[]): number {
  return (debts || []).reduce((s, d) => s + (Math.abs(num(d.balance)) * num(d.rate)) / 100 / 12, 0);
}

// Amortization at a fixed monthly payment: months until the balance hits
// zero and the total interest paid on the way. Null when balance or payment
// is missing, or when the payment doesn't cover the monthly interest (the
// balance would grow forever).
export function debtPayoff(d: Debt): { months: number; totalInterest: number } | null {
  const bal = Math.abs(num(d.balance));
  const pay = num(d.payment);
  if (!bal || !pay) return null;
  const r = num(d.rate) / 100 / 12;
  if (r <= 0) return { months: Math.ceil(bal / pay), totalInterest: 0 };
  if (pay <= bal * r) return null;
  const months = Math.ceil(Math.log(pay / (pay - bal * r)) / Math.log(1 + r));
  // walk the schedule for the exact total (the last payment is partial)
  let b = bal;
  let totalInterest = 0;
  for (let i = 0; i < months && b > 0; i++) {
    const int = b * r;
    totalInterest += int;
    b = b + int - pay;
  }
  return { months, totalInterest };
}

// "2 yr 3 mo" / "8 mo" for payoff horizons.
export function fmtMonths(m: number): string {
  const y = Math.floor(m / 12);
  const rest = m % 12;
  if (!y) return m + ' mo';
  return y + ' yr' + (rest ? ' ' + rest + ' mo' : '');
}

// Fraction of the given month that has elapsed: 1 for past months, 0 for
// future months, day-of-month based for the current one. Drives the
// "on pace for" budget projection.
export function monthElapsedFraction(key: string, now = new Date()): number {
  const cur = now.toISOString().slice(0, 7);
  if (key < cur) return 1;
  if (key > cur) return 0;
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.min(1, now.getDate() / days);
}

// Unrealized gain over cost basis, across holdings that have both a quantity
// and a purchase price; null when none do.
export function sharesGain(shares: Share[]): { gain: number; cost: number } | null {
  let gain = 0;
  let cost = 0;
  for (const s of shares || []) {
    const c = num(s.cost);
    const q = num(s.qty);
    if (!c || !q) continue;
    cost += c * q;
    gain += (num(s.price) - c) * q;
  }
  return cost > 0 ? { gain, cost } : null;
}

// History compaction: daily snapshots for the last 90 days, thinned to the
// last snapshot of each week beyond that, so the payload stays small forever.
export function compactHistory(history: Snapshot[], now = Date.now()): Snapshot[] {
  const cutoff = now - 90 * 86_400_000;
  const weekOf = (iso: string) => Math.floor(Date.parse(iso) / (7 * 86_400_000));
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.filter((h, i) => {
    if (Date.parse(h.date) >= cutoff) return true;
    const next = sorted[i + 1];
    return !next || weekOf(next.date) !== weekOf(h.date);
  });
}

// Plaintext CSV of all transactions — semicolon-separated with decimal comma
// so Norwegian Excel opens it directly.
export function txToCsv(tx: Tx[]): string {
  const esc = (s: string) => '"' + (s || '').replace(/"/g, '""') + '"';
  const rows = [...tx]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [t.date, esc(t.desc), t.amount.toFixed(2).replace('.', ','), t.category, esc(t.account || '')].join(';'));
  return ['date;description;amount;category;account', ...rows].join('\r\n');
}

// Transfers between own accounts are movements, not income or spending —
// every aggregate below leaves them out so spend totals, savings rate and
// recurring costs aren't skewed by e.g. a monthly OVERFØRING SPARING.
export function isFlow(t: Tx): boolean {
  return t.category !== 'Transfer';
}

// Income vs spend per month for the given month keys; spend is a positive
// number. Months without transactions come back as zeros.
export interface MonthFlow {
  key: string;
  income: number;
  spend: number;
}

export function monthlyFlows(tx: Tx[], monthKeys: string[]): MonthFlow[] {
  const map: Record<string, MonthFlow> = {};
  for (const k of monthKeys) map[k] = { key: k, income: 0, spend: 0 };
  for (const t of tx) {
    const g = map[t.date.slice(0, 7)];
    if (!g || !isFlow(t)) continue;
    if (t.amount > 0) g.income += t.amount;
    else g.spend += -t.amount;
  }
  return monthKeys.map((k) => map[k]);
}

// Income vs spend per calendar year across all transactions, newest first.
export interface YearFlow {
  year: string;
  income: number;
  spend: number;
}

export function yearlyFlows(tx: Tx[]): YearFlow[] {
  const map: Record<string, YearFlow> = {};
  for (const t of tx) {
    if (!isFlow(t)) continue;
    const y = t.date.slice(0, 4);
    const g = (map[y] ||= { year: y, income: 0, spend: 0 });
    if (t.amount > 0) g.income += t.amount;
    else g.spend += -t.amount;
  }
  return Object.values(map).sort((a, b) => b.year.localeCompare(a.year));
}

// Spend per category (positive numbers) within the given month keys.
export function catTotals(tx: Tx[], monthKeys: string[]): Record<string, number> {
  const keys = new Set(monthKeys);
  const out: Record<string, number> = {};
  for (const t of tx) {
    if (t.amount >= 0 || !isFlow(t) || !keys.has(t.date.slice(0, 7))) continue;
    out[t.category] = (out[t.category] || 0) - t.amount;
  }
  return out;
}

// Whole days from an ISO date to now; null for a missing/unparsable date.
export function daysSince(iso: string, now = Date.now()): number | null {
  const t = Date.parse(iso);
  if (!iso || isNaN(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}

// Recurring-expense candidates: negative transactions whose normalized
// description shows up in at least three of the given months.
export interface Recurring {
  desc: string;
  monthsSeen: number;
  avgPerMonth: number;
  last: number; // most recent single amount (positive number = cost)
}

export function recurringExpenses(tx: Tx[], monthKeys: string[]): Recurring[] {
  const keys = new Set(monthKeys);
  const byDesc: Record<string, { desc: string; months: Set<string>; total: number; lastDate: string; last: number }> = {};
  for (const t of tx) {
    if (t.amount >= 0 || !isFlow(t) || !keys.has(t.date.slice(0, 7))) continue;
    const n = normDesc(t.desc);
    const g = (byDesc[n] ||= { desc: t.desc, months: new Set(), total: 0, lastDate: '', last: 0 });
    g.months.add(t.date.slice(0, 7));
    g.total += -t.amount;
    if (t.date >= g.lastDate) {
      g.lastDate = t.date;
      g.last = -t.amount;
    }
  }
  return Object.values(byDesc)
    .filter((g) => g.months.size >= 3)
    .map((g) => ({ desc: g.desc, monthsSeen: g.months.size, avgPerMonth: g.total / g.months.size, last: g.last }))
    .sort((a, b) => b.avgPerMonth - a.avgPerMonth);
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Fictional sample dataset — "Load demo data" button (Overview empty state)
// and the seed for first-run on the public demo deployment
// (NEXT_PUBLIC_DEMO=true). Anchored to `month` so it always looks current.
export function buildDemoSeed(
  month: string,
): Pick<Data, 'tx' | 'accounts' | 'shares' | 'debts' | 'apartment' | 'history'> {
  const trendKeys = monthsEndingAt(month, 6);
  const mk = month;
  const pm = trendKeys[4];
  const ppm = trendKeys[3];
  const D = (key: string, day: string, desc: string, amount: number, account: string): Tx => ({
    id: uid(),
    date: key + '-' + day,
    desc,
    amount,
    category: categorize(desc, amount),
    account,
  });
  const tx = [
    D(mk, '01', 'LØNN ARBEIDSGIVER AS', 42500, 'SBM Checking'),
    D(mk, '01', 'HUSLEIE FELLESKOSTNADER', -4890, 'SBM Checking'),
    D(mk, '02', 'REMA 1000 MOA', -643.2, 'SBM Checking'),
    D(mk, '03', 'RUTER APP', -449, 'Trumf Visa'),
    D(mk, '04', 'NETFLIX.COM', -139, 'Trumf Visa'),
    D(mk, '05', 'KIWI 334 SENTRUM', -412.5, 'SBM Checking'),
    D(mk, '06', 'WOLT OSLO', -289, 'Trumf Visa'),
    D(mk, '08', 'VINMONOPOLET', -534, 'SBM Checking'),
    D(mk, '09', 'SPOTIFY AB', -129, 'Trumf Visa'),
    D(mk, '10', 'TAFJORD KRAFT STRØM', -1240, 'SBM Checking'),
    D(mk, '12', 'XXL SPORT', -1199, 'SBM Credit Card'),
    D(mk, '14', 'MENY CC VEST', -892.4, 'SBM Checking'),
    D(mk, '15', 'OVERFØRING SPARING', -5000, 'SBM Checking'),
    D(pm, '01', 'LØNN ARBEIDSGIVER AS', 42500, 'SBM Checking'),
    D(pm, '01', 'HUSLEIE FELLESKOSTNADER', -4890, 'SBM Checking'),
    D(pm, '03', 'REMA 1000 MOA', -1120.8, 'SBM Checking'),
    D(pm, '05', 'ESSO BENSIN', -740, 'Trumf Visa'),
    D(pm, '07', 'PEPPES PIZZA', -458, 'Trumf Visa'),
    D(pm, '09', 'ELKJØP MEGASTORE', -2490, 'SBM Credit Card'),
    D(pm, '11', 'KIWI 334 SENTRUM', -689.3, 'SBM Checking'),
    D(pm, '13', 'TELENOR MOBIL', -429, 'SBM Checking'),
    D(pm, '18', 'SATS TRENING', -659, 'SBM Checking'),
    D(pm, '22', 'APOTEK 1', -234, 'SBM Checking'),
    D(ppm, '01', 'LØNN ARBEIDSGIVER AS', 42500, 'SBM Checking'),
    D(ppm, '02', 'HUSLEIE FELLESKOSTNADER', -4890, 'SBM Checking'),
    D(ppm, '04', 'COOP EXTRA', -932.1, 'SBM Checking'),
    D(ppm, '08', 'VY TOG', -820, 'Trumf Visa'),
    D(ppm, '12', 'IKEA FURUSET', -1875, 'SBM Credit Card'),
    D(ppm, '16', 'FOODORA', -312, 'Trumf Visa'),
    D(ppm, '20', 'GJENSIDIGE FORSIKRING', -1580, 'SBM Checking'),
  ];
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  return {
    tx,
    accounts: [
      { id: 'a1', name: 'SBM Checking', balance: '48 250', updated: ago(0) },
      { id: 'a2', name: 'SBM Savings', balance: '215 000', updated: ago(8) },
      { id: 'a3', name: 'SBM Credit Card', balance: '-8 640', updated: ago(2) },
      { id: 'a4', name: 'Trumf Visa', balance: '-3 120', updated: ago(5) },
    ],
    shares: [
      { id: 's1', ticker: 'EQNR', name: 'Equinor', qty: '25', price: '312,40', cost: '285,00' },
      { id: 's2', ticker: 'DNB', name: 'DNB Bank', qty: '40', price: '228,10', cost: '196,50' },
      { id: 's3', ticker: 'NHY', name: 'Norsk Hydro', qty: '120', price: '71,86', cost: '78,20' },
    ],
    debts: [
      { id: 'd1', name: 'Boliglån DNB', balance: '3 120 000', rate: '5,4', payment: '18 500' },
      { id: 'd2', name: 'Studielån Lånekassen', balance: '238 000', rate: '4,9', payment: '2 100' },
    ],
    apartment: '4 850 000',
    history: trendKeys.map((k, i) => {
      const bank = 240000 + i * 2000 + (i % 2 ? 8500 : -6200);
      const shares = 24000 + i * 300;
      const property = 4716000 + i * 21700;
      const debt = 3390000 - i * 6000;
      return { date: k + '-01', net: bank + shares + property - debt, bank, shares, property, debt };
    }),
  };
}

// Statement parser: per line, find a date (dd.mm.yyyy / dd/mm/yyyy /
// dd-mm-yyyy / yyyy-mm-dd), strip all dates, and use the remaining text as
// description. The transaction amount is normally the LAST amount on the
// line — except when the last column is a running balance (typical bank
// exports: date, text, amount, balance). That case is detected across the
// whole paste: if consecutive multi-amount lines satisfy
// |balanceN − balanceN₋₁| = |amountN|, the last column is a balance and the
// second-to-last amount wins.
export function parseLines(text: string): ParsedLine[] {
  interface Row {
    date: string;
    desc: string;
    amts: number[];
  }
  const rows: Row[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let iso: string | null = null;
    let dateStr: string | null = null;
    let m = line.match(/(\d{2})[.\/-](\d{2})[.\/-](\d{4})/);
    if (m) {
      iso = m[3] + '-' + m[2] + '-' + m[1];
      dateStr = m[0];
    } else {
      m = line.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (m) {
        iso = m[0];
        dateStr = m[0];
      }
    }
    if (!iso || !dateStr) continue;
    let rest = line.split(dateStr).join(' ');
    rest = rest.replace(/(\d{2})[.\/-](\d{2})[.\/-](\d{4})/g, ' ').replace(/(\d{4})-(\d{2})-(\d{2})/g, ' ');
    const amts = rest.match(/-?\d{1,3}(?:[ .\u00a0]\d{3})+,\d{2}|-?\d+,\d{2}|-?\d+\.\d{2}/g);
    if (!amts || !amts.length) continue;
    let desc = rest;
    for (const a of amts) desc = desc.split(a).join(' ');
    desc = desc
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[-–—*:;|]+|[-–—*:;|]+$/g, '')
      .trim();
    rows.push({ date: iso, desc: desc || '(no description)', amts: amts.map(num) });
  }

  // Balance-column detection over consecutive lines with ≥2 amounts. The
  // balance diff equals the current line's amount when the paste is oldest
  // first, and the previous line's amount when it is newest first.
  const multi = rows.filter((r) => r.amts.length >= 2);
  let matches = 0;
  let misses = 0;
  for (let i = 1; i < multi.length; i++) {
    const last = multi[i].amts[multi[i].amts.length - 1];
    const prevLast = multi[i - 1].amts[multi[i - 1].amts.length - 1];
    const amt = multi[i].amts[multi[i].amts.length - 2];
    const prevAmt = multi[i - 1].amts[multi[i - 1].amts.length - 2];
    const diff = Math.abs(last - prevLast);
    if (Math.abs(diff - Math.abs(amt)) < 0.005 || Math.abs(diff - Math.abs(prevAmt)) < 0.005) matches++;
    else misses++;
  }
  const lastIsBalance = matches >= 2 && matches > misses;

  return rows.map((r) => ({
    date: r.date,
    desc: r.desc,
    amount: lastIsBalance && r.amts.length >= 2 ? r.amts[r.amts.length - 2] : r.amts[r.amts.length - 1],
  }));
}

// Apartment value scaled by the house price index: purchase price times the
// ratio between the latest quarter and the purchase year's average index.
export function estimateApartmentValue(buy: ApartmentBuy, idx: HouseIndex | null): number | null {
  if (!idx) return null;
  const price = num(buy?.price);
  const year = parseInt(buy?.year || '', 10);
  if (!price || !year) return null;
  const base = idx.years[String(year)];
  if (!base || !idx.latest?.index) return null;
  return price * (idx.latest.index / base);
}

// Property value used in net worth: a manually entered market value wins;
// otherwise the index estimate; otherwise 0.
export function propertyValue(d: Data): number {
  if (d.apartment && d.apartment.trim()) return num(d.apartment);
  return estimateApartmentValue(d.apartmentBuy, d.houseIndex) || 0;
}

// Dupe detection key against existing transactions.
export function dupeKey(t: { date: string; amount: number; desc: string }): string {
  return t.date + '|' + t.amount + '|' + t.desc.toLowerCase();
}
