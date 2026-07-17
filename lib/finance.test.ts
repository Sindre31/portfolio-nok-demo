import { describe, expect, it } from 'vitest';
import {
  Data,
  HouseIndex,
  Tx,
  Snapshot,
  catTotals,
  categorize,
  categorizeWith,
  compactHistory,
  daysSince,
  debtPayoff,
  debtsMonthlyInterest,
  debtsTotal,
  dupeKey,
  estimateApartmentValue,
  fmtAmt,
  fmtKr,
  fmtMonths,
  monthElapsedFraction,
  monthlyFlows,
  normDesc,
  num,
  parseLines,
  propertyValue,
  recurringExpenses,
  sharesGain,
  ssbRegionForKommune,
  txToCsv,
  yearlyFlows,
} from './finance';

describe('num', () => {
  it('parses Norwegian decimal comma', () => {
    expect(num('432,50')).toBe(432.5);
    expect(num('-1 234,56')).toBe(-1234.56);
  });

  it('treats dot as thousands separator only when a comma is present', () => {
    expect(num('1.234,56')).toBe(1234.56);
    expect(num('312.40')).toBe(312.4);
  });

  it('strips spaces, non-breaking spaces and kr', () => {
    expect(num('4 850 000')).toBe(4850000);
    expect(num('1 500 kr')).toBe(1500);
  });

  it('returns 0 for empty or garbage input', () => {
    expect(num('')).toBe(0);
    expect(num(null)).toBe(0);
    expect(num('abc')).toBe(0);
  });

  it('passes numbers through', () => {
    expect(num(-42.5)).toBe(-42.5);
  });
});

describe('fmtKr / fmtAmt', () => {
  it('rounds and space-groups totals with U+2212 minus', () => {
    expect(fmtKr(4850000)).toBe('4 850 000 kr');
    expect(fmtKr(-8640.4)).toBe('−8 640 kr');
    expect(fmtKr(0)).toBe('0 kr');
  });

  it('formats signed two-decimal amounts', () => {
    expect(fmtAmt(-1234.5)).toBe('−1 234,50');
    expect(fmtAmt(432.5)).toBe('+432,50');
  });
});

describe('categorize', () => {
  it('matches merchant rules regardless of sign', () => {
    expect(categorize('REMA 1000 MOA', -643.2)).toBe('Groceries');
    expect(categorize('NETFLIX.COM', -139)).toBe('Subscriptions');
    expect(categorize('TAFJORD KRAFT STRØM', -1240)).toBe('Bills');
    expect(categorize('HUSLEIE FELLESKOSTNADER', -4890)).toBe('Housing');
    expect(categorize('LØNN ARBEIDSGIVER AS', 42500)).toBe('Income');
    expect(categorize('OVERFØRING SPARING', -5000)).toBe('Transfer');
  });

  it('falls back on sign when no rule matches', () => {
    expect(categorize('VIPPS*OLA', -250)).toBe('Other');
    expect(categorize('VIPPS*OLA', 250)).toBe('Income');
  });
});

describe('parseLines', () => {
  it('parses dd.mm.yyyy lines with Norwegian amounts', () => {
    const rows = parseLines('01.06.2026  REMA 1000 MOA  -432,50');
    expect(rows).toEqual([{ date: '2026-06-01', desc: 'REMA 1000 MOA', amount: -432.5 }]);
  });

  it('takes the LAST amount when a single line gives no balance evidence', () => {
    const rows = parseLines('02.06.2026\tKIWI 334\t-412,50\t47 837,50');
    expect(rows[0].amount).toBe(47837.5);
  });

  it('detects a running-balance column and uses the amount before it', () => {
    // date, text, amount, balance — balance_n = balance_{n-1} + amount_n
    const rows = parseLines(
      [
        '01.06.2026\tLØNN ARBEIDSGIVER\t42 500,00\t90 000,00',
        '02.06.2026\tKIWI 334\t-412,50\t89 587,50',
        '03.06.2026\tRUTER APP\t-449,00\t89 138,50',
        '04.06.2026\tREMA 1000\t-643,20\t88 495,30',
      ].join('\n'),
    );
    expect(rows.map((r) => r.amount)).toEqual([42500, -412.5, -449, -643.2]);
  });

  it('detects the balance column in newest-first statements too', () => {
    const rows = parseLines(
      [
        '04.06.2026\tREMA 1000\t-643,20\t88 495,30',
        '03.06.2026\tRUTER APP\t-449,00\t89 138,50',
        '02.06.2026\tKIWI 334\t-412,50\t89 587,50',
      ].join('\n'),
    );
    expect(rows.map((r) => r.amount)).toEqual([-643.2, -449, -412.5]);
  });

  it('does NOT treat unrelated trailing amounts as a balance column', () => {
    // two amounts per line but no balance arithmetic between lines
    const rows = parseLines(
      ['01.06.2026 FX 100,00 -432,50', '02.06.2026 FX 200,00 -250,00', '03.06.2026 FX 300,00 -100,00'].join('\n'),
    );
    expect(rows.map((r) => r.amount)).toEqual([-432.5, -250, -100]);
  });

  it('keeps single-amount lines untouched when a balance column is detected', () => {
    const rows = parseLines(
      [
        '01.06.2026\tKIWI\t-412,50\t89 587,50',
        '02.06.2026\tRUTER\t-449,00\t89 138,50',
        '03.06.2026\tREMA\t-643,20\t88 495,30',
        '04.06.2026\tVIPPS*OLA\t-250,00',
      ].join('\n'),
    );
    expect(rows.map((r) => r.amount)).toEqual([-412.5, -449, -643.2, -250]);
  });

  it('supports dd/mm/yyyy, dd-mm-yyyy and yyyy-mm-dd dates', () => {
    const rows = parseLines(
      ['03/06/2026 WOLT OSLO -289,00', '04-06-2026 SPOTIFY AB -129,00', '2026-06-05 ESSO BENSIN -740,00'].join('\n'),
    );
    expect(rows.map((r) => r.date)).toEqual(['2026-06-03', '2026-06-04', '2026-06-05']);
    expect(rows.map((r) => r.amount)).toEqual([-289, -129, -740]);
  });

  it('parses space-grouped thousands amounts', () => {
    const rows = parseLines('01.06.2026 LØNN ARBEIDSGIVER 42 500,00');
    expect(rows[0].amount).toBe(42500);
  });

  it('skips lines without a date or without an amount', () => {
    const rows = parseLines(['Saldo per 01.06.2026', 'REMA 1000 -432,50', '', '01.06.2026 REMA -432,50'].join('\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0].desc).toBe('REMA');
  });

  it('strips dates and amounts out of the description', () => {
    const rows = parseLines('01.06.2026  02.06.2026  VIPPS*OLA NORDMANN  -250,00');
    expect(rows[0].desc).toBe('VIPPS*OLA NORDMANN');
    expect(rows[0].date).toBe('2026-06-01');
  });

  it('falls back to a placeholder description', () => {
    const rows = parseLines('01.06.2026 -250,00');
    expect(rows[0].desc).toBe('(no description)');
  });

  it('parses semicolon-separated CSV exports (file upload path)', () => {
    const rows = parseLines(
      ['dato;tekst;beløp', '01.06.2026;REMA 1000 MOA;-432,50', '02.06.2026;LØNN ARBEIDSGIVER;42 500,00'].join('\n'),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: '2026-06-01', amount: -432.5 });
    expect(rows[0].desc).toContain('REMA 1000 MOA');
    expect(rows[1].amount).toBe(42500);
  });
});

describe('apartment value from the house price index', () => {
  const idx: HouseIndex = {
    years: { '2019': 100, '2024': 130 },
    latest: { period: '2026K1', index: 140 },
    fetched: '2026-07-03',
  };
  const base: Data = {
    tx: [],
    accounts: [],
    shares: [],
    debts: [],
    catRules: [],
    apartment: '',
    apartmentBuy: { price: '4 200 000', year: '2019', sqm: '65', address: '', type: '00' },
    houseIndex: idx,
    history: [],
    budgets: {},
    lastBackup: '',
  };

  it('scales the purchase price by latest/purchase-year index', () => {
    expect(estimateApartmentValue(base.apartmentBuy, idx)).toBeCloseTo(4200000 * 1.4);
  });

  it('returns null without index, price or a known year', () => {
    expect(estimateApartmentValue(base.apartmentBuy, null)).toBeNull();
    expect(estimateApartmentValue({ price: '', year: '2019', sqm: '', address: '', type: '00' }, idx)).toBeNull();
    expect(estimateApartmentValue({ price: '1 000 000', year: '1985', sqm: '', address: '', type: '00' }, idx)).toBeNull();
  });

  it('maps municipality numbers to SSB regions', () => {
    expect(ssbRegionForKommune('0301').code).toBe('001'); // Oslo
    expect(ssbRegionForKommune('3201').code).toBe('001'); // Bærum
    expect(ssbRegionForKommune('3203').code).toBe('005'); // Asker → Akershus uten Bærum
    expect(ssbRegionForKommune('1103').code).toBe('002'); // Stavanger
    expect(ssbRegionForKommune('1108').code).toBe('008'); // Sandnes → Agder og Rogaland uten Stavanger
    expect(ssbRegionForKommune('4601').code).toBe('003'); // Bergen
    expect(ssbRegionForKommune('5001').code).toBe('004'); // Trondheim
    expect(ssbRegionForKommune('1508').label).toBe('Møre og Romsdal og Vestland uten Bergen'); // Ålesund
    expect(ssbRegionForKommune('5501').code).toBe('011'); // Tromsø → Nord-Norge
    expect(ssbRegionForKommune('9999').code).toBe('TOTAL'); // unknown → national
  });

  it('propertyValue: manual value wins, then estimate, then 0', () => {
    expect(propertyValue(base)).toBeCloseTo(5880000);
    expect(propertyValue({ ...base, apartment: '5 000 000' })).toBe(5000000);
    expect(propertyValue({ ...base, houseIndex: null })).toBe(0);
  });
});

describe('custom category rules', () => {
  const rules = [{ match: normDesc('VIPPS*OLA NORDMANN'), category: 'Dining' }];

  it('normDesc lowercases and collapses whitespace', () => {
    expect(normDesc('  VIPPS*OLA   NORDMANN ')).toBe('vipps*ola nordmann');
  });

  it('user rule beats the built-in fallback', () => {
    expect(categorize('VIPPS*OLA NORDMANN', -89)).toBe('Other');
    expect(categorizeWith(rules, 'VIPPS*OLA NORDMANN', -89)).toBe('Dining');
    expect(categorizeWith(rules, 'vipps*ola  nordmann', -89)).toBe('Dining');
  });

  it('user rule beats the built-in regexes too', () => {
    expect(categorizeWith([{ match: 'rema 1000 moa', category: 'Dining' }], 'REMA 1000 MOA', -100)).toBe('Dining');
  });

  it('falls through to the built-ins when no rule matches', () => {
    expect(categorizeWith(rules, 'REMA 1000 MOA', -100)).toBe('Groceries');
  });
});

describe('debtsTotal', () => {
  it('sums absolute owed amounts regardless of sign', () => {
    expect(
      debtsTotal([
        { id: 'a', name: 'Boliglån', balance: '3 120 000' },
        { id: 'b', name: 'Studielån', balance: '-238 000' },
        { id: 'c', name: 'Tom', balance: '' },
      ]),
    ).toBe(3358000);
    expect(debtsTotal([])).toBe(0);
  });
});

describe('txToCsv', () => {
  it('emits semicolon-separated rows with decimal comma, oldest first, quoted text', () => {
    const tx: Tx[] = [
      { id: '2', date: '2026-06-02', desc: 'KIWI "SENTRUM"', amount: -412.5, category: 'Groceries', account: 'SBM Checking' },
      { id: '1', date: '2026-06-01', desc: 'LØNN', amount: 42500, category: 'Income', account: 'SBM Checking' },
    ];
    const lines = txToCsv(tx).split('\r\n');
    expect(lines[0]).toBe('date;description;amount;category;account');
    expect(lines[1]).toBe('2026-06-01;"LØNN";42500,00;Income;"SBM Checking"');
    expect(lines[2]).toBe('2026-06-02;"KIWI ""SENTRUM""";-412,50;Groceries;"SBM Checking"');
  });
});

describe('recurringExpenses', () => {
  const T = (date: string, desc: string, amount: number): Tx => ({
    id: date + desc,
    date,
    desc,
    amount,
    category: 'Other',
    account: '',
  });
  const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];

  it('finds merchants seen in ≥3 distinct months and averages per month', () => {
    const tx = [
      T('2026-01-04', 'NETFLIX.COM', -139),
      T('2026-02-04', 'NETFLIX.COM', -139),
      T('2026-03-04', 'NETFLIX.COM', -149),
      T('2026-01-10', 'ENGANGSKJØP', -999),
      T('2026-02-11', 'TO GANGER', -50),
      T('2026-03-11', 'TO GANGER', -50),
    ];
    const rec = recurringExpenses(tx, months);
    expect(rec).toHaveLength(1);
    expect(rec[0].desc).toBe('NETFLIX.COM');
    expect(rec[0].monthsSeen).toBe(3);
    expect(rec[0].avgPerMonth).toBeCloseTo((139 + 139 + 149) / 3);
    expect(rec[0].last).toBe(149);
  });

  it('ignores income and transactions outside the window', () => {
    const tx = [
      T('2025-01-01', 'GAMMEL', -100),
      T('2026-01-01', 'LØNN', 42500),
      T('2026-02-01', 'LØNN', 42500),
      T('2026-03-01', 'LØNN', 42500),
    ];
    expect(recurringExpenses(tx, months)).toHaveLength(0);
  });

  it('ignores recurring transfers to own accounts', () => {
    const tx = [
      { ...T('2026-01-15', 'OVERFØRING SPARING', -5000), category: 'Transfer' },
      { ...T('2026-02-15', 'OVERFØRING SPARING', -5000), category: 'Transfer' },
      { ...T('2026-03-15', 'OVERFØRING SPARING', -5000), category: 'Transfer' },
    ];
    expect(recurringExpenses(tx, months)).toHaveLength(0);
  });
});

describe('monthlyFlows', () => {
  const T = (date: string, amount: number): Tx => ({ id: date + amount, date, desc: 'X', amount, category: 'Other', account: '' });

  it('splits income and spend per month and zero-fills empty months', () => {
    const tx = [T('2026-05-01', 42500), T('2026-05-02', -890.5), T('2026-06-10', -300), T('2025-06-10', -999)];
    const flows = monthlyFlows(tx, ['2026-04', '2026-05', '2026-06']);
    expect(flows).toEqual([
      { key: '2026-04', income: 0, spend: 0 },
      { key: '2026-05', income: 42500, spend: 890.5 },
      { key: '2026-06', income: 0, spend: 300 },
    ]);
  });

  it('does not count transfers between own accounts as income or spend', () => {
    const tx = [
      T('2026-06-01', -500),
      { ...T('2026-06-15', -5000), category: 'Transfer' },
      { ...T('2026-06-16', 5000), category: 'Transfer' },
    ];
    expect(monthlyFlows(tx, ['2026-06'])).toEqual([{ key: '2026-06', income: 0, spend: 500 }]);
  });
});

describe('catTotals', () => {
  it('sums spend per category inside the window, ignoring income', () => {
    const T = (date: string, amount: number, category: string): Tx => ({ id: date + category, date, desc: 'X', amount, category, account: '' });
    const tx = [
      T('2026-05-01', -100, 'Groceries'),
      T('2026-06-01', -50, 'Groceries'),
      T('2026-06-02', -200, 'Transport'),
      T('2026-06-03', 42500, 'Income'),
      T('2024-06-01', -999, 'Groceries'),
      T('2026-06-15', -5000, 'Transfer'),
    ];
    expect(catTotals(tx, ['2026-05', '2026-06'])).toEqual({ Groceries: 150, Transport: 200 });
  });
});

describe('daysSince', () => {
  const now = Date.parse('2026-07-03T12:00:00Z');

  it('counts whole days, clamps the future to 0 and rejects bad input', () => {
    expect(daysSince('2026-06-18', now)).toBe(15);
    expect(daysSince('2026-07-03', now)).toBe(0);
    expect(daysSince('2026-07-10', now)).toBe(0);
    expect(daysSince('', now)).toBeNull();
    expect(daysSince('not-a-date', now)).toBeNull();
  });
});

describe('debtsMonthlyInterest', () => {
  it('sums |balance|·rate/100/12 and skips debts without a rate', () => {
    const debts = [
      { id: '1', name: 'Boliglån', balance: '3 000 000', rate: '5,4' },
      { id: '2', name: 'Studielån', balance: '-240 000', rate: '5' },
      { id: '3', name: 'Uten rente', balance: '10 000', rate: '' },
    ];
    expect(debtsMonthlyInterest(debts)).toBeCloseTo((3_000_000 * 0.054) / 12 + (240_000 * 0.05) / 12);
    expect(debtsMonthlyInterest([])).toBe(0);
  });
});

describe('sharesGain', () => {
  const S = (qty: string, price: string, cost: string) => ({ id: qty + cost, ticker: 'X', name: '', qty, price, cost });

  it('sums unrealized gain over holdings that have qty and cost', () => {
    const g = sharesGain([S('10', '120', '100'), S('5', '80,50', '90'), S('99', '50', '')]);
    expect(g).not.toBeNull();
    expect(g!.cost).toBeCloseTo(10 * 100 + 5 * 90);
    expect(g!.gain).toBeCloseTo(10 * 20 + 5 * -9.5);
  });

  it('is null when no holding has a cost basis', () => {
    expect(sharesGain([S('10', '120', '')])).toBeNull();
    expect(sharesGain([])).toBeNull();
  });
});

describe('compactHistory', () => {
  const now = Date.parse('2026-07-03T12:00:00Z');
  const H = (date: string): Snapshot => ({ date, net: 1, bank: 1, shares: 0, property: 0 });

  it('keeps recent snapshots daily and old ones weekly (last of each week)', () => {
    const recent = ['2026-06-29', '2026-06-30', '2026-07-01'].map(H);
    // 2025-06: far older than 90 days. Epoch weeks run Thu–Wed, so 06-02/06-03
    // share a week and 06-08/06-09 share the next — the last of each survives.
    const old = ['2025-06-02', '2025-06-03', '2025-06-08', '2025-06-09'].map(H);
    const out = compactHistory([...old, ...recent], now);
    expect(out.map((h) => h.date)).toEqual(['2025-06-03', '2025-06-09', '2026-06-29', '2026-06-30', '2026-07-01']);
  });

  it('leaves a short recent history untouched', () => {
    const hist = ['2026-06-01', '2026-06-02', '2026-07-03'].map(H);
    expect(compactHistory(hist, now)).toEqual(hist);
  });
});

describe('dupeKey', () => {
  it('is case-insensitive on description and keyed on date+amount', () => {
    const a = { date: '2026-06-01', amount: -432.5, desc: 'REMA 1000 MOA' };
    const b = { date: '2026-06-01', amount: -432.5, desc: 'rema 1000 moa' };
    expect(dupeKey(a)).toBe(dupeKey(b));
    expect(dupeKey(a)).not.toBe(dupeKey({ ...a, date: '2026-06-02' }));
    expect(dupeKey(a)).not.toBe(dupeKey({ ...a, amount: -432.51 }));
  });
});

describe('debtPayoff', () => {
  const debt = (balance: string, rate: string, payment: string) => ({ id: 'd', name: '', balance, rate, payment });

  it('returns null without a balance or payment', () => {
    expect(debtPayoff(debt('', '5', '1000'))).toBeNull();
    expect(debtPayoff(debt('100 000', '5', ''))).toBeNull();
  });

  it('divides evenly at zero interest', () => {
    expect(debtPayoff(debt('120 000', '', '10 000'))).toEqual({ months: 12, totalInterest: 0 });
    expect(debtPayoff(debt('125 000', '0', '10 000'))?.months).toBe(13);
  });

  it('computes months and total interest for a standard amortization', () => {
    // 100 000 at 12% nominal (1%/mo) with 8 885 kr/mo ≈ 12 months
    const p = debtPayoff(debt('100 000', '12', '8 885'));
    expect(p?.months).toBe(12);
    // total interest on a 1-year 12% annuity of 100k is ≈ 6 619 kr
    expect(p!.totalInterest).toBeGreaterThan(6500);
    expect(p!.totalInterest).toBeLessThan(6750);
  });

  it('returns null when the payment does not cover the interest', () => {
    // 1%/mo on 100 000 = 1 000 kr/mo; paying exactly that never amortizes
    expect(debtPayoff(debt('100 000', '12', '1 000'))).toBeNull();
    expect(debtPayoff(debt('100 000', '12', '900'))).toBeNull();
  });

  it('is sign-insensitive on the balance', () => {
    expect(debtPayoff(debt('-120 000', '', '10 000'))?.months).toBe(12);
  });
});

describe('fmtMonths', () => {
  it('formats months, years and mixed horizons', () => {
    expect(fmtMonths(8)).toBe('8 mo');
    expect(fmtMonths(12)).toBe('1 yr');
    expect(fmtMonths(27)).toBe('2 yr 3 mo');
  });
});

describe('monthElapsedFraction', () => {
  it('is 1 for past months and 0 for future months', () => {
    const now = new Date('2026-07-04T12:00:00Z');
    expect(monthElapsedFraction('2026-06', now)).toBe(1);
    expect(monthElapsedFraction('2026-08', now)).toBe(0);
  });

  it('is day-of-month based for the current month', () => {
    const now = new Date('2026-07-04T12:00:00Z');
    // constructed from local getDate/getMonth, so allow either 3rd or 4th
    const frac = monthElapsedFraction('2026-07', now);
    expect(frac).toBeGreaterThan(0.05);
    expect(frac).toBeLessThan(0.2);
  });
});

describe('yearlyFlows', () => {
  const T = (date: string, amount: number, category = 'Other'): Tx => ({ id: date + amount, date, desc: 'X', amount, category, account: '' });

  it('groups income and spend per calendar year, newest first, skipping transfers', () => {
    const tx = [
      T('2025-03-01', 42500, 'Income'),
      T('2025-03-05', -10000),
      T('2026-01-01', 42500, 'Income'),
      T('2026-01-10', -8000),
      T('2026-02-15', -5000, 'Transfer'),
    ];
    expect(yearlyFlows(tx)).toEqual([
      { year: '2026', income: 42500, spend: 8000 },
      { year: '2025', income: 42500, spend: 10000 },
    ]);
  });

  it('is empty without transactions', () => {
    expect(yearlyFlows([])).toEqual([]);
  });
});
