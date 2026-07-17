'use client';

import { useRef, useState } from 'react';
import { BOLIGTYPER, Data, daysSince, debtPayoff, debtsMonthlyInterest, debtsTotal, estimateApartmentValue, fmtKr, fmtMonths, num, propertyValue, sharesGain, uid } from '@/lib/finance';
import { ACCENT, MONO, dashedBtn, eyebrow, fieldInput, ghostBtn, monoField, monoRightField, panel, primaryBtn, xBtn } from './ui';

interface Props {
  data: Data;
  commit: (patch: Partial<Data>) => void;
  onExportBackup: () => Promise<void>;
  onRestoreFile: (file: File, onError: (msg: string) => void) => Promise<void>;
  onWipe: () => void;
  onChangePass: (current: string, next: string) => Promise<string>;
}

export default function AssetsView({ data, commit, onExportBackup, onRestoreFile, onWipe, onChangePass }: Props) {
  const [priceText, setPriceText] = useState('');
  const [resetArmed, setResetArmed] = useState(false);
  const [restoreArmed, setRestoreArmed] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [quoteMsg, setQuoteMsg] = useState('');
  const [fetchingQuotes, setFetchingQuotes] = useState(false);
  const [houseMsg, setHouseMsg] = useState('');
  const [fetchingIndex, setFetchingIndex] = useState(false);
  const [passCur, setPassCur] = useState('');
  const [passNew, setPassNew] = useState('');
  const [passNew2, setPassNew2] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const bankTotal = data.accounts.reduce((s, a) => s + num(a.balance), 0);
  const sharesTotal = data.shares.reduce((s, x) => s + num(x.qty) * num(x.price), 0);
  const aptEstimate = estimateApartmentValue(data.apartmentBuy, data.houseIndex);
  const aptInUse = propertyValue(data);
  const sqm = num(data.apartmentBuy.sqm);
  const debtTotal = debtsTotal(data.debts);
  const debtInterest = debtsMonthlyInterest(data.debts);
  const gains = sharesGain(data.shares);
  const quoteAge = daysSince(data.lastQuotes);

  // Only ticker symbols / fund names go to /api/quotes — never quantities or balances.
  const onFetchQuotes = async () => {
    const tickers = [...new Set(data.shares.map((s) => s.ticker.trim().toUpperCase()).filter(Boolean))];
    if (!tickers.length) {
      setQuoteMsg('Add ticker symbols or fund names first');
      return;
    }
    setFetchingQuotes(true);
    setQuoteMsg('');
    try {
      const r = await fetch('/api/quotes?tickers=' + encodeURIComponent(tickers.join(',')));
      const j = await r.json();
      if (!r.ok) throw new Error();
      const got = Object.keys(j.quotes || {});
      commit({
        shares: data.shares.map((x) => {
          const q = j.quotes?.[x.ticker.trim().toUpperCase()];
          return q ? { ...x, price: String(q.price).replace('.', ',') } : x;
        }),
        ...(got.length ? { lastQuotes: new Date().toISOString().slice(0, 10) } : {}),
      });
      setQuoteMsg(
        got.length
          ? 'Updated ' + got.length + ' of ' + tickers.length + ' from Nordnet ✓' +
            (j.errors?.length ? ' — not found: ' + j.errors.join(', ') : '')
          : 'No matching tickers found on Nordnet: ' + tickers.join(', '),
      );
    } catch {
      setQuoteMsg('Could not fetch prices from Nordnet');
    } finally {
      setFetchingQuotes(false);
    }
  };

  // The address is sent (only) to resolve which regional SSB series to use.
  const onFetchIndex = async () => {
    setFetchingIndex(true);
    setHouseMsg('');
    try {
      const addr = data.apartmentBuy.address.trim();
      const params = new URLSearchParams();
      if (addr) params.set('address', addr);
      params.set('type', data.apartmentBuy.type || '00');
      const r = await fetch('/api/house-index?' + params.toString());
      const j = await r.json();
      if (!r.ok || !j.latest) throw new Error();
      commit({ houseIndex: { years: j.years, latest: j.latest, fetched: j.fetched, region: j.region, boligtype: j.boligtype } });
      setHouseMsg(
        (j.note ? j.note + ' — ' : '') +
          'SSB index for ' + (j.region?.label || 'Hele landet') + ' · ' + (j.boligtype?.label || 'Alle boligtyper') +
          ' · ' + j.latest.period + ' ✓',
      );
    } catch {
      setHouseMsg('Could not fetch the SSB house price index');
    } finally {
      setFetchingIndex(false);
    }
  };

  const onApplyPrices = () => {
    const updates: Record<string, number> = {};
    for (const m of priceText.matchAll(/([A-Za-zÆØÅæøå0-9.\-]+)[\s:=]+(-?[\d.,]+)/g)) {
      updates[m[1].toUpperCase()] = num(m[2]);
    }
    commit({
      shares: data.shares.map((x) =>
        updates[x.ticker.toUpperCase()] != null
          ? { ...x, price: String(updates[x.ticker.toUpperCase()]).replace('.', ',') }
          : x,
      ),
    });
    setPriceText('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860 }}>
      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={eyebrow}>BANK ACCOUNTS</div>
          <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600 }}>{fmtKr(bankTotal)}</div>
        </div>
        {data.accounts.map((a) => {
          const age = a.balance.trim() && a.updated ? daysSince(a.updated) : null;
          return (
          <div key={a.id} style={{ display: 'grid', gridTemplateColumns: '1fr 140px 44px 30px', gap: 10, alignItems: 'center' }}>
            <input
              value={a.name}
              onChange={(e) => commit({ accounts: data.accounts.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)) })}
              style={fieldInput}
            />
            <input
              value={a.balance}
              onChange={(e) =>
                commit({
                  accounts: data.accounts.map((x) =>
                    x.id === a.id ? { ...x, balance: e.target.value, updated: new Date().toISOString().slice(0, 10) } : x,
                  ),
                })
              }
              placeholder="0"
              style={monoRightField}
            />
            <span
              title={a.updated ? 'Balance last updated ' + a.updated : 'No update date recorded yet'}
              style={{ fontFamily: MONO, fontSize: 11, textAlign: 'right', color: age !== null && age > 30 ? '#B7935B' : '#3A4650' }}
            >
              {age === null ? '' : age === 0 ? 'today' : age + 'd'}
            </span>
            <button
              className="xbtn"
              title="Delete account"
              aria-label="Delete account"
              onClick={() => commit({ accounts: data.accounts.filter((x) => x.id !== a.id) })}
              style={{ ...xBtn, fontSize: 15 }}
            >
              ×
            </button>
          </div>
          );
        })}
        <button
          className="ghost"
          onClick={() => commit({ accounts: [...data.accounts, { id: uid(), name: 'New account', balance: '' }] })}
          style={dashedBtn}
        >
          + Add account
        </button>
      </div>

      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <div style={eyebrow}>SHARES & FUNDS (NORDNET)</div>
            {data.shares.length > 0 && quoteAge !== null && (
              <span
                title={'Prices last fetched ' + data.lastQuotes}
                style={{ fontFamily: MONO, fontSize: 10, color: quoteAge > 7 ? '#B7935B' : '#3A4650' }}
              >
                prices {quoteAge === 0 ? 'from today' : quoteAge + 'd old'}
              </span>
            )}
          </div>
          <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600 }}>
            {fmtKr(sharesTotal)}
            {gains && (
              <span style={{ marginLeft: 10, fontSize: 12, color: gains.gain >= 0 ? ACCENT : '#F0716E' }}>
                {(gains.gain >= 0 ? '+' : '') + fmtKr(gains.gain)} ({(gains.gain >= 0 ? '+' : '−') +
                  Math.abs(Math.round((gains.gain / gains.cost) * 100))}
                %)
              </span>
            )}
          </div>
        </div>
        <div style={{ overflowX: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '140px 1fr 60px 90px 90px 100px 90px 30px',
            gap: 10,
            fontFamily: MONO,
            fontSize: 10,
            letterSpacing: 1,
            color: '#5C6B76',
            minWidth: 640,
          }}
        >
          <span>TICKER/FUND</span>
          <span>NAME</span>
          <span style={{ textAlign: 'right' }}>QTY</span>
          <span style={{ textAlign: 'right' }}>COST/SH</span>
          <span style={{ textAlign: 'right' }}>PRICE</span>
          <span style={{ textAlign: 'right' }}>VALUE</span>
          <span style={{ textAlign: 'right' }}>+/−</span>
          <span></span>
        </div>
        {data.shares.map((s) => (
          <div
            key={s.id}
            style={{ display: 'grid', gridTemplateColumns: '140px 1fr 60px 90px 90px 100px 90px 30px', gap: 10, alignItems: 'center', minWidth: 640 }}
          >
            <input
              value={s.ticker}
              onChange={(e) =>
                commit({ shares: data.shares.map((x) => (x.id === s.id ? { ...x, ticker: e.target.value } : x)) })
              }
              placeholder="EQNR / fund name"
              style={monoField}
            />
            <input
              value={s.name}
              onChange={(e) => commit({ shares: data.shares.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) })}
              placeholder="Company"
              style={fieldInput}
            />
            <input
              value={s.qty}
              onChange={(e) => commit({ shares: data.shares.map((x) => (x.id === s.id ? { ...x, qty: e.target.value } : x)) })}
              placeholder="0"
              style={monoRightField}
            />
            <input
              value={s.cost}
              onChange={(e) => commit({ shares: data.shares.map((x) => (x.id === s.id ? { ...x, cost: e.target.value } : x)) })}
              placeholder="—"
              style={monoRightField}
            />
            <input
              value={s.price}
              onChange={(e) => commit({ shares: data.shares.map((x) => (x.id === s.id ? { ...x, price: e.target.value } : x)) })}
              placeholder="0,00"
              style={monoRightField}
            />
            <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right' }}>{fmtKr(num(s.qty) * num(s.price))}</span>
            {(() => {
              const g = num(s.cost) && num(s.qty) ? (num(s.price) - num(s.cost)) * num(s.qty) : null;
              return (
                <span style={{ fontFamily: MONO, fontSize: 12, textAlign: 'right', color: g === null ? '#3A4650' : g >= 0 ? ACCENT : '#F0716E' }}>
                  {g === null ? '—' : (g >= 0 ? '+' : '') + fmtKr(g)}
                </span>
              );
            })()}
            <button
              className="xbtn"
              title="Delete holding"
              aria-label="Delete holding"
              onClick={() => commit({ shares: data.shares.filter((x) => x.id !== s.id) })}
              style={{ ...xBtn, fontSize: 15 }}
            >
              ×
            </button>
          </div>
        ))}
        </div>
        <button
          className="ghost"
          onClick={() => commit({ shares: [...data.shares, { id: uid(), ticker: '', name: '', qty: '', price: '', cost: '' }] })}
          style={dashedBtn}
        >
          + Add holding
        </button>
        <div style={{ borderTop: '1px solid #1E262E', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              onClick={() => void onFetchQuotes()}
              disabled={fetchingQuotes}
              style={{ ...primaryBtn, padding: '9px 18px', fontSize: 12, opacity: fetchingQuotes ? 0.6 : 1 }}
            >
              {fetchingQuotes ? 'FETCHING…' : 'FETCH NORDNET PRICES'}
            </button>
            <span style={{ fontSize: 11, color: '#5C6B76' }}>Looks up the tickers and fund names above — nothing else is sent.</span>
          </div>
          {quoteMsg && (
            <div style={{ color: quoteMsg.includes('✓') ? ACCENT : '#F0716E', fontFamily: MONO, fontSize: 12 }}>{quoteMsg}</div>
          )}
          <div style={{ fontSize: 12, color: '#5C6B76' }}>
            Or bulk price update — paste one per line: <span style={{ fontFamily: MONO, color: '#7D8890' }}>EQNR 342,50</span>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <input
              value={priceText}
              onChange={(e) => setPriceText(e.target.value)}
              placeholder="EQNR 342,50  DNB 228"
              style={{ ...monoField, flex: 1 }}
            />
            <button className="ghost" onClick={onApplyPrices} style={{ ...ghostBtn, padding: '8px 14px' }}>
              Update
            </button>
          </div>
        </div>
      </div>

      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={eyebrow}>PROPERTY</div>
          <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600 }}>{fmtKr(aptInUse)}</div>
        </div>
        <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 1, color: '#5C6B76' }}>ADDRESS</div>
        <input
          value={data.apartmentBuy.address}
          onChange={(e) => commit({ apartmentBuy: { ...data.apartmentBuy, address: e.target.value } })}
          placeholder="Kipervikgata 5, Ålesund"
          style={fieldInput}
        />
        <div style={{ fontSize: 11, color: '#5C6B76', marginTop: -6 }}>
          Picks the matching regional SSB price series (Oslo, Bergen, Trondheim, Stavanger, …) instead of the national
          one. Sent only to Kartverket&apos;s public address lookup — nothing else attached.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          {(
            [
              ['PURCHASE PRICE', data.apartmentBuy.price, 'price', '4 200 000'],
              ['YEAR', data.apartmentBuy.year, 'year', '2019'],
              ['SIZE M²', data.apartmentBuy.sqm, 'sqm', '65'],
            ] as const
          ).map(([label, value, field, ph]) => (
            <div key={field} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 1, color: '#5C6B76' }}>{label}</span>
              <input
                value={value}
                onChange={(e) => commit({ apartmentBuy: { ...data.apartmentBuy, [field]: e.target.value } })}
                placeholder={ph}
                style={monoRightField}
              />
            </div>
          ))}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 1, color: '#5C6B76' }}>TYPE</span>
            <select
              value={data.apartmentBuy.type || '00'}
              onChange={(e) => commit({ apartmentBuy: { ...data.apartmentBuy, type: e.target.value } })}
              style={{ background: '#0A0D10', border: '1px solid #2E3A44', color: '#E6EDF3', fontSize: 13, padding: '8px 10px', minWidth: 0 }}
            >
              {Object.entries(BOLIGTYPER).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={() => void onFetchIndex()}
            disabled={fetchingIndex}
            style={{ ...primaryBtn, padding: '9px 18px', fontSize: 12, opacity: fetchingIndex ? 0.6 : 1 }}
          >
            {fetchingIndex ? 'FETCHING…' : data.houseIndex ? 'REFRESH SSB INDEX' : 'FETCH SSB INDEX'}
          </button>
          {data.houseIndex && (
            <span style={{ fontFamily: MONO, fontSize: 11, color: '#5C6B76' }}>
              SSB index · {data.houseIndex.region?.label || 'Hele landet'} ·{' '}
              {data.houseIndex.boligtype?.label || 'Alle boligtyper'} · {data.houseIndex.latest.period} · fetched{' '}
              {data.houseIndex.fetched}
            </span>
          )}
        </div>
        {houseMsg && (
          <div style={{ color: houseMsg.includes('✓') ? ACCENT : '#F0716E', fontFamily: MONO, fontSize: 12 }}>{houseMsg}</div>
        )}
        {aptEstimate !== null && (
          <div style={{ borderTop: '1px solid #1E262E', paddingTop: 12, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: '#5C6B76' }}>INDEX ESTIMATE</div>
              <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, color: data.apartment.trim() ? '#7D8890' : ACCENT }}>
                {fmtKr(aptEstimate)}
              </div>
            </div>
            {sqm > 0 && (
              <div>
                <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: '#5C6B76' }}>PER M²</div>
                <div style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600 }}>{fmtKr(aptEstimate / sqm)}</div>
              </div>
            )}
          </div>
        )}
        {!data.houseIndex && (data.apartmentBuy.price || data.apartmentBuy.year) && (
          <div style={{ fontSize: 12, color: '#5C6B76' }}>Fetch the SSB index to compute the estimate.</div>
        )}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: '#AEB9C2', flex: 1, minWidth: 180 }}>
            Manual market value — overrides the index estimate when set
          </span>
          <input
            value={data.apartment}
            onChange={(e) => commit({ apartment: e.target.value })}
            placeholder="auto"
            style={{ ...monoRightField, width: 200 }}
          />
        </div>
      </div>

      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={eyebrow}>LIABILITIES</div>
          <div style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600, color: debtTotal > 0 ? '#F0716E' : '#E6EDF3' }}>
            {debtTotal > 0 ? '−' + fmtKr(debtTotal) : fmtKr(0)}
          </div>
        </div>
        <div style={{ fontSize: 12, color: '#5C6B76' }}>
          Mortgage, student loan, car loan … — subtracted from net worth. Enter the amount owed, and optionally the
          nominal annual interest rate (monthly cost) and what you pay per month (payoff estimate).
        </div>
        <div style={{ overflowX: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 60px 120px 100px 100px 30px',
            gap: 10,
            fontFamily: MONO,
            fontSize: 10,
            letterSpacing: 1,
            color: '#5C6B76',
            minWidth: 560,
          }}
        >
          <span></span>
          <span style={{ textAlign: 'right' }}>RATE %</span>
          <span style={{ textAlign: 'right' }}>BALANCE</span>
          <span style={{ textAlign: 'right' }}>PAYMENT/MO</span>
          <span style={{ textAlign: 'right' }}>INTEREST/MO</span>
          <span></span>
        </div>
        {data.debts.map((d) => (
          <div
            key={d.id}
            style={{ display: 'grid', gridTemplateColumns: '1fr 60px 120px 100px 100px 30px', gap: 10, alignItems: 'center', minWidth: 560 }}
          >
            <input
              value={d.name}
              onChange={(e) => commit({ debts: data.debts.map((x) => (x.id === d.id ? { ...x, name: e.target.value } : x)) })}
              style={fieldInput}
            />
            <input
              value={d.rate}
              onChange={(e) => commit({ debts: data.debts.map((x) => (x.id === d.id ? { ...x, rate: e.target.value } : x)) })}
              placeholder="—"
              style={monoRightField}
            />
            <input
              value={d.balance}
              onChange={(e) => commit({ debts: data.debts.map((x) => (x.id === d.id ? { ...x, balance: e.target.value } : x)) })}
              placeholder="0"
              style={monoRightField}
            />
            <input
              value={d.payment}
              onChange={(e) => commit({ debts: data.debts.map((x) => (x.id === d.id ? { ...x, payment: e.target.value } : x)) })}
              placeholder="—"
              style={monoRightField}
            />
            <span style={{ fontFamily: MONO, fontSize: 12, textAlign: 'right', color: num(d.rate) ? '#F0716E' : '#3A4650' }}>
              {num(d.rate) && num(d.balance) ? fmtKr((Math.abs(num(d.balance)) * num(d.rate)) / 100 / 12) : '—'}
            </span>
            <button
              className="xbtn"
              title="Delete liability"
              aria-label="Delete liability"
              onClick={() => commit({ debts: data.debts.filter((x) => x.id !== d.id) })}
              style={{ ...xBtn, fontSize: 15 }}
            >
              ×
            </button>
          </div>
        ))}
        </div>
        {debtInterest > 0 && (
          <div style={{ fontFamily: MONO, fontSize: 12, color: '#7D8890', textAlign: 'right' }}>
            ≈ <span style={{ color: '#F0716E' }}>{fmtKr(debtInterest)}</span>/mo in interest at the given rates
          </div>
        )}
        {data.debts.some((d) => num(d.payment) > 0) && (
          <div style={{ borderTop: '1px solid #1E262E', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {data.debts
              .filter((d) => num(d.payment) > 0 && num(d.balance) > 0)
              .map((d) => {
                const p = debtPayoff(d);
                return (
                  <div key={d.id} style={{ fontFamily: MONO, fontSize: 12, color: '#7D8890' }}>
                    {d.name || 'Debt'}:{' '}
                    {p ? (
                      <>
                        paid off in <span style={{ color: '#E6EDF3' }}>{fmtMonths(p.months)}</span>
                        {p.totalInterest > 0 && (
                          <>
                            {' '}· ≈ <span style={{ color: '#F0716E' }}>{fmtKr(p.totalInterest)}</span> total interest
                          </>
                        )}
                      </>
                    ) : (
                      <span style={{ color: '#F0716E' }}>payment doesn&apos;t cover the monthly interest — balance grows</span>
                    )}
                  </div>
                );
              })}
          </div>
        )}
        <button
          className="ghost"
          onClick={() => commit({ debts: [...data.debts, { id: uid(), name: 'Boliglån', balance: '', rate: '', payment: '' }] })}
          style={dashedBtn}
        >
          + Add liability
        </button>
      </div>

      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={eyebrow}>CATEGORY RULES</div>
        <div style={{ fontSize: 12, color: '#5C6B76' }}>
          Created when you change a category in the Transactions tab; applied to future imports and to transactions
          with the same description. Exact match on the merchant text.
        </div>
        {data.catRules.map((r) => (
          <div key={r.match} style={{ display: 'grid', gridTemplateColumns: '1fr 130px 30px', gap: 10, alignItems: 'center' }}>
            <span
              style={{ fontFamily: MONO, fontSize: 12, color: '#AEB9C2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {r.match}
            </span>
            <span style={{ fontFamily: MONO, fontSize: 12, color: ACCENT }}>{r.category}</span>
            <button
              className="xbtn"
              title="Delete rule"
              aria-label="Delete rule"
              onClick={() => commit({ catRules: data.catRules.filter((x) => x.match !== r.match) })}
              style={{ ...xBtn, fontSize: 15 }}
            >
              ×
            </button>
          </div>
        ))}
        {data.catRules.length === 0 && (
          <div style={{ fontSize: 13, color: '#5C6B76' }}>No rules yet — change a category on a transaction to create one.</div>
        )}
      </div>

      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={eyebrow}>BACKUP</div>
        <div style={{ fontSize: 13, color: '#7D8890', lineHeight: 1.6 }}>
          Browser storage can be wiped by clearing site data — and Safari deletes it after 7 days without a visit.
          Download an encrypted backup file now and then; it can only be opened with your current passcode. Restoring
          replaces everything in this browser with the file&apos;s contents (including its passcode).
        </div>
        <input
          ref={restoreInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            setRestoreArmed(false);
            if (f) void onRestoreFile(f, setBackupMsg);
          }}
        />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            onClick={() => {
              setBackupMsg('');
              void onExportBackup().then(() =>
                setBackupMsg('Backup downloaded ✓ Keep the file somewhere safe — it only opens with your current passcode.'),
              );
            }}
            style={{ ...primaryBtn, padding: '10px 22px', fontSize: 13 }}
          >
            DOWNLOAD BACKUP
          </button>
          <button
            className="ghost"
            onClick={() => {
              setBackupMsg('');
              if (!restoreArmed) {
                setRestoreArmed(true);
                return;
              }
              restoreInputRef.current?.click();
            }}
            style={{ ...ghostBtn, padding: '10px 18px', letterSpacing: 1 }}
          >
            {restoreArmed ? 'CLICK AGAIN TO CHOOSE FILE' : 'RESTORE FROM FILE'}
          </button>
        </div>
        {backupMsg && (
          <div style={{ color: backupMsg.includes('✓') ? ACCENT : '#F0716E', fontFamily: MONO, fontSize: 12 }}>{backupMsg}</div>
        )}
      </div>

      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={eyebrow}>PASSCODE</div>
        <div style={{ fontSize: 12, color: '#5C6B76' }}>
          Re-encrypts everything in this browser under the new passcode. Backup files made before the change still
          open with the old one — download a fresh backup afterwards.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <input
            type="password"
            value={passCur}
            onChange={(e) => {
              setPassCur(e.target.value);
              setPassMsg('');
            }}
            placeholder="Current passcode"
            autoComplete="current-password"
            style={fieldInput}
          />
          <input
            type="password"
            value={passNew}
            onChange={(e) => {
              setPassNew(e.target.value);
              setPassMsg('');
            }}
            placeholder="New passcode"
            autoComplete="new-password"
            style={fieldInput}
          />
          <input
            type="password"
            value={passNew2}
            onChange={(e) => {
              setPassNew2(e.target.value);
              setPassMsg('');
            }}
            placeholder="Repeat new passcode"
            autoComplete="new-password"
            style={fieldInput}
          />
        </div>
        <div>
          <button
            disabled={changingPass || !passCur || !passNew}
            onClick={() => {
              if (passNew !== passNew2) {
                setPassMsg('New passcodes don’t match');
                return;
              }
              setChangingPass(true);
              void onChangePass(passCur, passNew)
                .then((err) => {
                  setPassMsg(err || 'Passcode changed ✓ Remember to download a new backup.');
                  if (!err) {
                    setPassCur('');
                    setPassNew('');
                    setPassNew2('');
                  }
                })
                .finally(() => setChangingPass(false));
            }}
            style={{ ...primaryBtn, padding: '9px 18px', fontSize: 12, opacity: changingPass || !passCur || !passNew ? 0.6 : 1 }}
          >
            {changingPass ? 'CHANGING…' : 'CHANGE PASSCODE'}
          </button>
        </div>
        {passMsg && (
          <div style={{ color: passMsg.includes('✓') ? ACCENT : '#F0716E', fontFamily: MONO, fontSize: 12 }}>{passMsg}</div>
        )}
      </div>

      <div
        style={{
          border: '1px solid #33231F',
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: 12, color: '#7D8890' }}>
          Wipes all transactions, accounts, holdings and passcode from this browser.
        </div>
        <button
          onClick={() => {
            if (!resetArmed) {
              setResetArmed(true);
              return;
            }
            onWipe();
          }}
          style={{
            background: 'none',
            border: '1px solid #6B3A36',
            color: '#F0716E',
            padding: '8px 14px',
            fontSize: 12,
            cursor: 'pointer',
            fontFamily: MONO,
          }}
        >
          {resetArmed ? 'CLICK AGAIN TO CONFIRM' : 'RESET ALL DATA'}
        </button>
      </div>
    </div>
  );
}
