'use client';

import { useState } from 'react';
import { Data, daysSince, debtsTotal, fmtAmt, fmtDate, fmtDateShort, fmtKr, isFlow, monthLabel, monthsEndingAt, num, propertyValue } from '@/lib/finance';
import { ACCENT, MONO, amtStyle, dashedBtn, eyebrow, panel } from './ui';

interface Props {
  data: Data;
  month: string;
  onLoadDemo: () => void;
  onGoAssets: () => void;
}

const warnBanner = {
  border: '1px solid #4A3B22',
  background: '#1A1610',
  color: '#B7935B',
  fontFamily: MONO,
  fontSize: 12,
  padding: '10px 14px',
  letterSpacing: 0.5,
  textAlign: 'left',
  cursor: 'pointer',
  width: '100%',
} as const;

export default function OverviewView({ data, month, onLoadDemo, onGoAssets }: Props) {
  // ---- totals ----
  const bankTotal = data.accounts.reduce((s, a) => s + num(a.balance), 0);
  const sharesTotal = data.shares.reduce((s, x) => s + num(x.qty) * num(x.price), 0);
  const apt = propertyValue(data);
  const debt = debtsTotal(data.debts);
  const assets = bankTotal + sharesTotal + apt;
  const net = assets - debt;
  const allocColors = [ACCENT, '#5EAAD3', '#B7935B'];
  const allocData: Array<[string, number]> = [
    ['Bank', bankTotal],
    ['Shares', sharesTotal],
    ['Property', apt],
  ];
  const isEmpty = data.tx.length === 0 && sharesTotal === 0 && apt === 0;

  // Backup nudge: browser storage is fragile, so once there is real data,
  // warn when the last encrypted backup is missing or older than 14 days.
  const backupAge = daysSince(data.lastBackup);
  const hasData = data.tx.length > 0 || (data.history || []).length > 0;
  const backupWarning = !hasData
    ? ''
    : backupAge === null
      ? 'No encrypted backup yet — browser storage can be wiped by clearing site data. Download one from the Assets tab.'
      : backupAge > 14
        ? 'Last encrypted backup is ' + backupAge + ' days old — download a fresh one from the Assets tab.'
        : '';

  // Stale balances: manual account balances silently rot; warn when one with
  // a value hasn't been touched in over 30 days. Accounts from before the
  // `updated` field existed can't be judged, so they stay quiet until edited.
  const staleAccounts = data.accounts.filter((a) => {
    if (!a.balance.trim() || !a.updated) return false;
    const age = daysSince(a.updated);
    return age !== null && age > 30;
  });

  // ---- net worth history ----
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [range, setRange] = useState<'3M' | '1Y' | 'ALL'>('ALL');
  const allHist = [...(data.history || [])].sort((a, b) => a.date.localeCompare(b.date));
  const rangeDays = range === '3M' ? 91 : range === '1Y' ? 365 : null;
  const cutoff = rangeDays === null ? '' : new Date(Date.now() - rangeDays * 86_400_000).toISOString().slice(0, 10);
  const ranged = cutoff ? allHist.filter((h) => h.date >= cutoff) : allHist;
  // fall back to everything when the window is too sparse to draw
  const hist = ranged.length >= 2 ? ranged : allHist;
  const hasHistory = hist.length >= 2;
  // chart geometry (viewBox units); shared with the hover overlay
  const CH_H = 170;
  const CH_PAD = 12;
  let chartLo = 0;
  let chartHi = 1;
  let nwPoints = '';
  let nwArea = '';
  let nwChangeFmt = '';
  let nwChangeColor = ACCENT;
  let nwStartLabel = '';
  let nwEndLabel = '';
  let nwMaxFmt = '';
  let nwMinFmt = '';
  if (hasHistory) {
    const vals = hist.map((h) => h.net);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi === lo) {
      hi += 1;
      lo -= 1;
    }
    chartLo = lo;
    chartHi = hi;
    const W = 600;
    const px = (i: number) => (i / (hist.length - 1)) * W;
    const py = (v: number) => CH_H - CH_PAD - ((v - lo) / (hi - lo)) * (CH_H - 2 * CH_PAD);
    const pts = hist.map((h, i) => px(i).toFixed(1) + ',' + py(h.net).toFixed(1));
    nwPoints = pts.join(' ');
    nwArea = 'M' + pts.join(' L') + ' L' + W + ',' + CH_H + ' L0,' + CH_H + ' Z';
    const diff = vals[vals.length - 1] - vals[0];
    nwChangeFmt = (diff >= 0 ? '+' : '') + fmtKr(diff);
    nwChangeColor = diff >= 0 ? ACCENT : '#F0716E';
    nwStartLabel = fmtDateShort(hist[0].date);
    nwEndLabel = fmtDateShort(hist[hist.length - 1].date);
    nwMaxFmt = fmtKr(hi);
    nwMinFmt = fmtKr(lo);
  }

  // ---- spending trend: 6 months ending at the selected month ----
  const trendKeys = monthsEndingAt(month, 6);
  const spendOf = (key: string) =>
    data.tx.filter((t) => t.date.slice(0, 7) === key && t.amount < 0 && isFlow(t)).reduce((s, t) => s - t.amount, 0);
  const trendVals = trendKeys.map(spendOf);
  const trendMax = Math.max(...trendVals, 1);

  const sorted = [...data.tx].sort((a, b) => b.date.localeCompare(a.date));
  const recentTx = sorted.slice(0, 8);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      {backupWarning && (
        <button onClick={onGoAssets} title="Open the Assets tab" style={warnBanner}>
          ⚠ {backupWarning}
        </button>
      )}
      {staleAccounts.length > 0 && (
        <button onClick={onGoAssets} title="Open the Assets tab" style={warnBanner}>
          ⚠ Balance not updated in over 30 days: {staleAccounts.map((a) => a.name).join(', ')} — net worth may be
          stale. Refresh it in the Assets tab.
        </button>
      )}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 2, color: '#5C6B76', marginBottom: 8 }}>
            NET WORTH
          </div>
          <div style={{ fontFamily: MONO, fontSize: 44, fontWeight: 600, lineHeight: 1 }}>{fmtKr(net)}</div>
          {debt > 0 && (
            <div style={{ fontFamily: MONO, fontSize: 12, color: '#5C6B76', marginTop: 8 }}>
              Assets {fmtKr(assets)} · Debt <span style={{ color: '#F0716E' }}>−{fmtKr(debt)}</span>
            </div>
          )}
        </div>
        {isEmpty && (
          <button className="ghost" onClick={onLoadDemo} style={{ ...dashedBtn, padding: '10px 18px', fontSize: 13 }}>
            Load sample data →
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', height: 10, background: '#11161B', overflow: 'hidden' }}>
          {allocData.map(([name, v], i) => (
            <div
              key={name}
              style={{ width: (assets > 0 ? (Math.max(v, 0) / assets) * 100 : 0) + '%', background: allocColors[i], height: '100%' }}
            />
          ))}
        </div>
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          {allocData.map(([name, v], i) => (
            <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 9, height: 9, background: allocColors[i], flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: '#7D8890' }}>{name}</span>
              <span style={{ fontFamily: MONO, fontSize: 13 }}>{fmtKr(v)}</span>
              <span style={{ fontFamily: MONO, fontSize: 12, color: '#5C6B76' }}>
                {assets > 0 ? (v > 0 && v / assets < 0.01 ? '<1%' : Math.round((v / assets) * 100) + '%') : '—'}
              </span>
            </div>
          ))}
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
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
            <div style={eyebrow}>NET WORTH HISTORY</div>
            {allHist.length >= 2 && (
              <div style={{ display: 'flex', gap: 2 }}>
                {(['3M', '1Y', 'ALL'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontFamily: MONO,
                      fontSize: 10,
                      letterSpacing: 1,
                      padding: '2px 7px',
                      color: range === r ? ACCENT : '#5C6B76',
                      borderBottom: '1px solid ' + (range === r ? ACCENT : 'transparent'),
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>
          {hasHistory && (
            <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600, color: nwChangeColor }}>{nwChangeFmt}</div>
          )}
        </div>
        {hasHistory ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: MONO, fontSize: 10, color: '#5C6B76' }}>high {nwMaxFmt}</span>
              <span style={{ fontFamily: MONO, fontSize: 10, color: '#5C6B76' }}>low {nwMinFmt}</span>
            </div>
            <div
              style={{ position: 'relative', cursor: 'crosshair', touchAction: 'pan-y' }}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const frac = (e.clientX - rect.left) / rect.width;
                setHoverIdx(Math.max(0, Math.min(hist.length - 1, Math.round(frac * (hist.length - 1)))));
              }}
              onMouseLeave={() => setHoverIdx(null)}
              onTouchStart={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const frac = (e.touches[0].clientX - rect.left) / rect.width;
                setHoverIdx(Math.max(0, Math.min(hist.length - 1, Math.round(frac * (hist.length - 1)))));
              }}
              onTouchMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const frac = (e.touches[0].clientX - rect.left) / rect.width;
                setHoverIdx(Math.max(0, Math.min(hist.length - 1, Math.round(frac * (hist.length - 1)))));
              }}
              onTouchEnd={() => setHoverIdx(null)}
            >
              <svg viewBox="0 0 600 170" preserveAspectRatio="none" style={{ width: '100%', height: 150, display: 'block' }}>
                <path d={nwArea} fill={ACCENT} opacity="0.10" />
                <polyline points={nwPoints} fill="none" stroke={ACCENT} style={{ strokeWidth: 2 }} />
              </svg>
              {hoverIdx !== null &&
                hoverIdx < hist.length &&
                (() => {
                  const h = hist[hoverIdx];
                  const fx = hoverIdx / (hist.length - 1);
                  // same y mapping as the polyline, scaled to the rendered 150px height
                  const yPx = ((CH_H - CH_PAD - ((h.net - chartLo) / (chartHi - chartLo)) * (CH_H - 2 * CH_PAD)) / CH_H) * 150;
                  const flip = fx > 0.55;
                  const overlay = { position: 'absolute' as const, pointerEvents: 'none' as const };
                  return (
                    <>
                      <div style={{ ...overlay, top: 0, bottom: 0, left: fx * 100 + '%', width: 1, background: '#3A4650' }} />
                      <div
                        style={{
                          ...overlay,
                          left: fx * 100 + '%',
                          top: yPx,
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: ACCENT,
                          border: '2px solid #0A0D10',
                          transform: 'translate(-50%, -50%)',
                        }}
                      />
                      <div
                        style={{
                          ...overlay,
                          top: 6,
                          left: flip ? undefined : 'calc(' + fx * 100 + '% + 12px)',
                          right: flip ? 'calc(' + (1 - fx) * 100 + '% + 12px)' : undefined,
                          background: '#0D1114',
                          border: '1px solid #2E3A44',
                          padding: '8px 10px',
                          whiteSpace: 'nowrap',
                          zIndex: 2,
                        }}
                      >
                        <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 1, color: '#5C6B76', marginBottom: 3 }}>
                          {fmtDateShort(h.date)}
                        </div>
                        <div style={{ fontFamily: MONO, fontSize: 15, fontWeight: 600, color: '#E6EDF3' }}>{fmtKr(h.net)}</div>
                        <div style={{ fontFamily: MONO, fontSize: 10, color: '#7D8890', marginTop: 4, lineHeight: 1.6 }}>
                          Bank {fmtKr(h.bank || 0)}
                          <br />
                          Shares {fmtKr(h.shares || 0)}
                          <br />
                          Property {fmtKr(h.property || 0)}
                          {(h.debt || 0) > 0 && (
                            <>
                              <br />
                              <span style={{ color: '#F0716E' }}>Debt −{fmtKr(h.debt || 0)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: MONO, fontSize: 10, color: '#5C6B76' }}>{nwStartLabel}</span>
              <span style={{ fontFamily: MONO, fontSize: 10, color: '#5C6B76' }}>{nwEndLabel}</span>
            </div>
          </div>
        ) : (
          <div style={{ color: '#5C6B76', fontSize: 13, lineHeight: 1.6 }}>
            A snapshot of your net worth is saved automatically each day you update balances, holdings or transactions.
            The chart appears once there are two or more days of history.
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <div style={panel}>
          <div style={{ ...eyebrow, marginBottom: 16 }}>SPENDING · LAST 6 MONTHS</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 130 }}>
            {trendKeys.map((k, i) => (
              <div
                key={k}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  height: '100%',
                  gap: 6,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontFamily: MONO,
                    fontSize: 10,
                    color: '#7D8890',
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                  }}
                >
                  {trendVals[i] > 0 ? Math.round(trendVals[i] / 1000) + 'k' : ''}
                </div>
                <div
                  style={{
                    height: Math.max((trendVals[i] / trendMax) * 100, 2) + '%',
                    background: k === month ? ACCENT : '#2E3A44',
                    width: '100%',
                  }}
                />
                <div style={{ fontFamily: MONO, fontSize: 10, color: '#5C6B76', textAlign: 'center' }}>
                  {monthLabel(k).slice(0, 3)}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div style={panel}>
          <div style={{ ...eyebrow, marginBottom: 16 }}>RECENT TRANSACTIONS</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {recentTx.map((t) => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 12,
                  padding: '7px 0',
                  borderBottom: '1px solid #161C22',
                }}
              >
                <span style={{ fontFamily: MONO, fontSize: 11, color: '#5C6B76', flexShrink: 0 }}>{fmtDate(t.date)}</span>
                <span style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {t.desc}
                </span>
                <span style={amtStyle(t.amount)}>{fmtAmt(t.amount)}</span>
              </div>
            ))}
            {sorted.length === 0 && (
              <div style={{ color: '#5C6B76', fontSize: 13, padding: '12px 0' }}>
                No transactions yet — use the Import tab.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
