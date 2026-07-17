'use client';

import {
  Data,
  catTotals,
  fmtKr,
  isFlow,
  monthElapsedFraction,
  monthLabel,
  monthlyFlows,
  monthsEndingAt,
  normDesc,
  num,
  recurringExpenses,
  shiftMonthKey,
  yearlyFlows,
} from '@/lib/finance';
import { ACCENT, MONO, eyebrow, monoRightField, panel } from './ui';

interface Props {
  data: Data;
  month: string;
  setMonth: (key: string) => void;
  commit: (patch: Partial<Data>) => void;
}

const navBtn = {
  background: '#11161B',
  border: '1px solid #2E3A44',
  color: '#E6EDF3',
  width: 34,
  height: 34,
  cursor: 'pointer',
  fontSize: 16,
} as const;

const statLabel = { fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: '#5C6B76' } as const;
const statValue = { fontFamily: MONO, fontSize: 20, fontWeight: 600 } as const;

const SPEND_RED = '#F0716E';

// Year-over-year change of a spend total: up is red (worse), down is green.
const yoyFmt = (cur: number, prev: number) => {
  const r = Math.round(((cur - prev) / prev) * 100);
  return { text: (r > 0 ? '+' : r < 0 ? '−' : '±') + Math.abs(r) + '%', color: r > 0 ? SPEND_RED : r < 0 ? ACCENT : '#5C6B76' };
};

const catGrid = '110px 1fr 100px 100px 90px 100px 52px';

export default function ExpensesView({ data, month, setMonth, commit }: Props) {
  // 12 months ending at the selected month
  const keys = monthsEndingAt(month, 12);
  const keySet = new Set(keys);
  // transfers between own accounts are movements, not income or spending
  const inWindow = data.tx.filter((t) => keySet.has(t.date.slice(0, 7)) && isFlow(t));
  const spendTx = inWindow.filter((t) => t.amount < 0);

  const flows = monthlyFlows(data.tx, keys);
  const flowMax = Math.max(...flows.map((f) => Math.max(f.income, f.spend)), 1);

  const spendOf = (key: string) => flows.find((f) => f.key === key)?.spend || 0;
  const monthsWithData = flows.filter((f) => f.income > 0 || f.spend > 0).length;
  const totalSpend = spendTx.reduce((s, t) => s - t.amount, 0);
  const totalIncome = inWindow.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const avgSpend = monthsWithData ? totalSpend / monthsWithData : 0;
  const thisMonthSpend = spendOf(month);
  const savings = totalIncome - totalSpend;
  const savingsRate = totalIncome > 0 ? Math.round((savings / totalIncome) * 100) : null;

  // Months the bank balance would last at the average burn rate.
  const bankTotal = data.accounts.reduce((s, a) => s + num(a.balance), 0);
  const runway = bankTotal > 0 && avgSpend > 0 ? bankTotal / avgSpend : null;

  // Mid-month budget pace: fraction of the selected month elapsed (1 for past
  // months, so projections only appear for the current one).
  const monthFrac = monthElapsedFraction(month);
  const projecting = monthFrac > 0.1 && monthFrac < 1;
  const projectedSpend = projecting ? thisMonthSpend / monthFrac : thisMonthSpend;

  // previous 12-month window, for year-over-year comparison
  const priorByCat = catTotals(data.tx, monthsEndingAt(shiftMonthKey(keys[0], -1), 12));
  const priorTotal = Object.values(priorByCat).reduce((s, v) => s + v, 0);

  // per-category: 12-month total, monthly average, this month
  const byCat: Record<string, { total: number; thisMonth: number }> = {};
  for (const t of spendTx) {
    const g = (byCat[t.category] ||= { total: 0, thisMonth: 0 });
    g.total += -t.amount;
    if (t.date.slice(0, 7) === month) g.thisMonth += -t.amount;
  }
  const catRows = Object.entries(byCat).sort((a, b) => b[1].total - a[1].total);
  const catMax = catRows.length ? catRows[0][1].total : 1;

  const budgetTotal = catRows.reduce((s, [name]) => s + num(data.budgets[name]), 0);

  // top merchants over the window
  const byMerchant: Record<string, { desc: string; total: number; count: number }> = {};
  for (const t of spendTx) {
    const n = normDesc(t.desc);
    const g = (byMerchant[n] ||= { desc: t.desc, total: 0, count: 0 });
    g.total += -t.amount;
    g.count++;
  }
  const merchants = Object.values(byMerchant)
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  const recurring = recurringExpenses(data.tx, monthsEndingAt(month, 6));
  const recurringSum = recurring.reduce((s, r) => s + r.avgPerMonth, 0);

  const years = yearlyFlows(data.tx);
  const yearGrid = '60px 1fr 1fr 1fr 64px';

  const windowLabel = monthLabel(keys[0]) + ' – ' + monthLabel(month);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={() => setMonth(shiftMonthKey(month, -1))} style={navBtn}>
            ‹
          </button>
          <button
            onClick={() => setMonth(new Date().toISOString().slice(0, 7))}
            title="Jump to the current month"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: '#E6EDF3',
              fontFamily: MONO,
              fontSize: 14,
              fontWeight: 600,
              minWidth: 190,
              textAlign: 'center',
            }}
          >
            {windowLabel}
          </button>
          <button onClick={() => setMonth(shiftMonthKey(month, 1))} style={navBtn}>
            ›
          </button>
        </div>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <div>
            <div style={statLabel}>THIS MONTH</div>
            <div style={statValue}>{fmtKr(thisMonthSpend)}</div>
          </div>
          <div>
            <div style={statLabel}>AVG / MONTH</div>
            <div style={statValue}>{fmtKr(avgSpend)}</div>
          </div>
          <div>
            <div style={statLabel}>12M TOTAL</div>
            <div style={statValue}>{fmtKr(totalSpend)}</div>
          </div>
          {priorTotal > 0 && (
            <div>
              <div style={statLabel}>VS PRIOR 12M</div>
              <div style={{ ...statValue, color: yoyFmt(totalSpend, priorTotal).color }}>
                {yoyFmt(totalSpend, priorTotal).text}
              </div>
            </div>
          )}
          <div title="Transfers between own accounts are not counted as income or spending">
            <div style={statLabel}>12M SAVED (IN − OUT)</div>
            <div style={{ ...statValue, color: savings >= 0 ? ACCENT : SPEND_RED }}>{fmtKr(savings)}</div>
          </div>
          {savingsRate !== null && (
            <div title="Share of 12-month income not spent">
              <div style={statLabel}>SAVINGS RATE</div>
              <div style={{ ...statValue, color: savingsRate >= 0 ? ACCENT : SPEND_RED }}>{savingsRate}%</div>
            </div>
          )}
          {runway !== null && (
            <div title="Bank balance ÷ average monthly spend">
              <div style={statLabel}>RUNWAY</div>
              <div style={statValue}>{runway >= 10 ? Math.round(runway) : runway.toFixed(1).replace('.', ',')} mo</div>
            </div>
          )}
        </div>
      </div>

      {spendTx.length === 0 ? (
        <div style={{ ...panel, color: '#5C6B76', fontSize: 13 }}>
          No expenses in this 12-month window — import transactions first.
        </div>
      ) : (
        <>
          <div style={panel}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 12,
                flexWrap: 'wrap',
                marginBottom: 14,
              }}
            >
              <div style={eyebrow}>CASH FLOW · LAST 12 MONTHS</div>
              <div style={{ display: 'flex', gap: 16 }}>
                {(
                  [
                    ['In', ACCENT],
                    ['Out', SPEND_RED],
                  ] as const
                ).map(([label, color]) => (
                  <span key={label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#7D8890' }}>
                    <span style={{ width: 9, height: 9, background: color, display: 'inline-block' }} />
                    {label}
                  </span>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, height: 160 }}>
              {flows.map((f) => {
                const net = f.income - f.spend;
                const hasAny = f.income > 0 || f.spend > 0;
                return (
                  <div
                    key={f.key}
                    style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}
                    title={monthLabel(f.key) + ': in ' + fmtKr(f.income) + ' · out ' + fmtKr(f.spend)}
                  >
                    <div
                      style={{
                        fontFamily: MONO,
                        fontSize: 10,
                        textAlign: 'center',
                        color: net >= 0 ? ACCENT : SPEND_RED,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                      }}
                    >
                      {hasAny ? (net >= 0 ? '+' : '−') + Math.round(Math.abs(net) / 1000) + 'k' : ''}
                    </div>
                    <div style={{ flex: 1, display: 'flex', gap: 2, alignItems: 'flex-end' }}>
                      <div style={{ flex: 1, height: Math.max((f.income / flowMax) * 100, hasAny ? 1 : 0) + '%', background: ACCENT, opacity: 0.85 }} />
                      <div style={{ flex: 1, height: Math.max((f.spend / flowMax) * 100, hasAny ? 1 : 0) + '%', background: SPEND_RED, opacity: 0.75 }} />
                    </div>
                    <div style={{ fontFamily: MONO, fontSize: 10, color: f.key === month ? '#AEB9C2' : '#5C6B76', textAlign: 'center' }}>
                      {monthLabel(f.key).slice(0, 3)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={panel}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 12,
                flexWrap: 'wrap',
                marginBottom: 16,
              }}
            >
              <div style={eyebrow}>BY CATEGORY · LAST 12 MONTHS</div>
              {budgetTotal > 0 && (
                <div style={{ fontFamily: MONO, fontSize: 12, color: thisMonthSpend > budgetTotal ? SPEND_RED : '#7D8890' }}>
                  This month {fmtKr(thisMonthSpend)} of {fmtKr(budgetTotal)} budgeted
                  {projecting && thisMonthSpend > 0 && (
                    <span style={{ color: projectedSpend > budgetTotal ? SPEND_RED : ACCENT }}>
                      {' '}· on pace for ~{fmtKr(projectedSpend)}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div style={{ overflowX: 'auto' }}>
            <div style={{ minWidth: 700 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: catGrid,
                gap: 12,
                fontFamily: MONO,
                fontSize: 10,
                letterSpacing: 1,
                color: '#5C6B76',
                marginBottom: 8,
              }}
            >
              <span></span>
              <span></span>
              <span style={{ textAlign: 'right' }}>AVG / MONTH</span>
              <span style={{ textAlign: 'right' }}>THIS MONTH</span>
              <span style={{ textAlign: 'right' }}>BUDGET / MO</span>
              <span style={{ textAlign: 'right' }}>12M TOTAL</span>
              <span style={{ textAlign: 'right' }}>YOY</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {catRows.map(([name, v]) => {
                const budget = num(data.budgets[name]);
                const overBudget = budget > 0 && v.thisMonth > budget;
                const projected = projecting ? v.thisMonth / monthFrac : v.thisMonth;
                const overPace = budget > 0 && !overBudget && projecting && v.thisMonth > 0 && projected > budget;
                const prior = priorByCat[name] || 0;
                const yoy = prior > 0 ? yoyFmt(v.total, prior) : null;
                return (
                  <div key={name} style={{ display: 'grid', gridTemplateColumns: catGrid, alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 13, color: '#AEB9C2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {name}
                    </span>
                    <div style={{ height: 14, background: '#0A0D10' }}>
                      <div style={{ width: (v.total / catMax) * 100 + '%', height: '100%', background: ACCENT, opacity: 0.85 }} />
                    </div>
                    <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right' }}>
                      {fmtKr(monthsWithData ? v.total / monthsWithData : 0)}
                    </span>
                    <span
                      style={{
                        fontFamily: MONO,
                        fontSize: 13,
                        textAlign: 'right',
                        color: overBudget ? SPEND_RED : overPace ? '#B7935B' : v.thisMonth ? '#E6EDF3' : '#3A4650',
                      }}
                      title={
                        overBudget
                          ? fmtKr(v.thisMonth - budget) + ' over budget'
                          : overPace
                            ? 'On pace for ~' + fmtKr(projected) + ' of ' + fmtKr(budget) + ' budgeted'
                            : undefined
                      }
                    >
                      {fmtKr(v.thisMonth)}
                    </span>
                    <input
                      value={data.budgets[name] || ''}
                      placeholder="—"
                      onChange={(e) => commit({ budgets: { ...data.budgets, [name]: e.target.value } })}
                      style={{ ...monoRightField, padding: '4px 6px', fontSize: 12, width: '100%' }}
                    />
                    <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right', color: '#7D8890' }}>{fmtKr(v.total)}</span>
                    <span style={{ fontFamily: MONO, fontSize: 12, textAlign: 'right', color: yoy ? yoy.color : '#3A4650' }}>
                      {yoy ? yoy.text : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
            </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            <div style={panel}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginBottom: 4 }}>
                <div style={eyebrow}>RECURRING · SEEN ≥3 OF LAST 6 MONTHS</div>
                <div style={{ fontFamily: MONO, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtKr(recurringSum)}/mo</div>
              </div>
              <div style={{ fontSize: 11, color: '#5C6B76', marginBottom: 12 }}>
                Subscriptions, bills and other fixed costs detected from repeated merchant descriptions.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {recurring.slice(0, 12).map((r) => (
                  <div
                    key={r.desc}
                    style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '6px 0', borderBottom: '1px solid #161C22' }}
                  >
                    <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.desc}
                    </span>
                    <span style={{ fontFamily: MONO, fontSize: 11, color: '#5C6B76', flexShrink: 0 }}>{r.monthsSeen}/6 mo</span>
                    <span style={{ fontFamily: MONO, fontSize: 13, flexShrink: 0 }}>{fmtKr(r.avgPerMonth)}</span>
                  </div>
                ))}
                {recurring.length === 0 && (
                  <div style={{ color: '#5C6B76', fontSize: 13, padding: '10px 0' }}>
                    Nothing recurring detected yet — needs the same merchant in three different months.
                  </div>
                )}
              </div>
            </div>

            <div style={panel}>
              <div style={{ ...eyebrow, marginBottom: 16 }}>TOP MERCHANTS · LAST 12 MONTHS</div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {merchants.map((m) => (
                  <div
                    key={m.desc}
                    style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '6px 0', borderBottom: '1px solid #161C22' }}
                  >
                    <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.desc}
                    </span>
                    <span style={{ fontFamily: MONO, fontSize: 11, color: '#5C6B76', flexShrink: 0 }}>×{m.count}</span>
                    <span style={{ fontFamily: MONO, fontSize: 13, flexShrink: 0 }}>{fmtKr(m.total)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {years.length > 1 && (
            <div style={panel}>
              <div style={{ ...eyebrow, marginBottom: 16 }}>BY YEAR · ALL TRANSACTIONS</div>
              <div style={{ overflowX: 'auto' }}>
                <div style={{ minWidth: 480 }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: yearGrid,
                      gap: 12,
                      fontFamily: MONO,
                      fontSize: 10,
                      letterSpacing: 1,
                      color: '#5C6B76',
                      marginBottom: 8,
                    }}
                  >
                    <span></span>
                    <span style={{ textAlign: 'right' }}>IN</span>
                    <span style={{ textAlign: 'right' }}>OUT</span>
                    <span style={{ textAlign: 'right' }}>SAVED</span>
                    <span style={{ textAlign: 'right' }}>RATE</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {years.map((y) => {
                      const saved = y.income - y.spend;
                      const rate = y.income > 0 ? Math.round((saved / y.income) * 100) : null;
                      return (
                        <div key={y.year} style={{ display: 'grid', gridTemplateColumns: yearGrid, gap: 12, alignItems: 'center' }}>
                          <span style={{ fontFamily: MONO, fontSize: 13, color: '#AEB9C2' }}>{y.year}</span>
                          <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right', color: ACCENT }}>{fmtKr(y.income)}</span>
                          <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right' }}>{fmtKr(y.spend)}</span>
                          <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right', color: saved >= 0 ? ACCENT : SPEND_RED }}>
                            {fmtKr(saved)}
                          </span>
                          <span style={{ fontFamily: MONO, fontSize: 12, textAlign: 'right', color: '#7D8890' }}>
                            {rate === null ? '—' : rate + '%'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
