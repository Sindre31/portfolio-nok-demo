'use client';

import { useState } from 'react';
import { CATS, Data, Tx, categorizeWith, fmtAmt, fmtDate, fmtDateShort, fmtKr, isFlow, monthLabel, normDesc, num, shiftMonthKey, txToCsv, uid } from '@/lib/finance';
import { ACCENT, MONO, amtStyle, catSelect, dashedBtn, eyebrow, fieldInput, ghostBtn, monoField, monoRightField, panel, primaryBtn, xBtn } from './ui';

interface Props {
  data: Data;
  month: string;
  setMonth: (key: string) => void;
  filter: string;
  setFilter: (v: string) => void;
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

export default function TransactionsView({ data, month, setMonth, filter, setFilter, commit }: Props) {
  const [ruleMsg, setRuleMsg] = useState('');

  // Manual entry — for the cash expense or one-off that never hits a
  // statement. Sign comes from the Expense/Income select.
  const [adding, setAdding] = useState(false);
  const [addDate, setAddDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [addDesc, setAddDesc] = useState('');
  const [addAmount, setAddAmount] = useState('');
  const [addKind, setAddKind] = useState<'expense' | 'income'>('expense');
  const [addAccount, setAddAccount] = useState('');

  // Inline editing — click a row's date, description or amount to fix it in
  // place. Enter saves, Escape cancels. Category has its own select and the
  // learned-rule flow, so it stays out of edit mode.
  const [editId, setEditId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');

  const startEdit = (t: Tx) => {
    setEditId(t.id);
    setEditDate(t.date);
    setEditDesc(t.desc);
    setEditAmount(String(t.amount).replace('.', ','));
  };

  const saveEdit = () => {
    const desc = editDesc.trim();
    const amount = num(editAmount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDate) || !desc || !amount) return;
    commit({ tx: data.tx.map((x) => (x.id === editId ? { ...x, date: editDate, desc, amount } : x)) });
    setEditId(null);
    // follow the row if its month changed (unless a search shows all months)
    if (!filter.trim() && editDate.slice(0, 7) !== month) setMonth(editDate.slice(0, 7));
  };

  const editKeys = (e: { key: string }) => {
    if (e.key === 'Enter') saveEdit();
    if (e.key === 'Escape') setEditId(null);
  };

  const onAdd = () => {
    const amt = Math.abs(num(addAmount));
    if (!addDate || !addDesc.trim() || !amt) return;
    const amount = addKind === 'expense' ? -amt : amt;
    const t: Tx = {
      id: uid(),
      date: addDate,
      desc: addDesc.trim(),
      amount,
      category: categorizeWith(data.catRules, addDesc, amount),
      account: addAccount || data.accounts[0]?.name || '',
    };
    commit({ tx: [...data.tx, t] });
    setMonth(addDate.slice(0, 7));
    setAddDesc('');
    setAddAmount('');
  };

  // Changing a category teaches the app: save a rule for this exact merchant
  // text and apply it to every transaction with the same description.
  const onChangeCategory = (t: Tx, category: string) => {
    const n = normDesc(t.desc);
    const siblings = data.tx.filter((x) => normDesc(x.desc) === n);
    commit({
      tx: data.tx.map((x) => (normDesc(x.desc) === n ? { ...x, category } : x)),
      catRules: [...data.catRules.filter((r) => r.match !== n), { match: n, category }],
    });
    setRuleMsg(
      'Rule saved: “' + t.desc + '” → ' + category +
        (siblings.length > 1 ? ' (applied to ' + siblings.length + ' transactions)' : '') +
        ' — future imports follow it. Manage rules in the Assets tab.',
    );
  };

  const onExportCsv = () => {
    const blob = new Blob(['﻿' + txToCsv(data.tx)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'transactions-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const sorted = [...data.tx].sort((a, b) => b.date.localeCompare(a.date));
  const monthTx = sorted.filter((t) => t.date.slice(0, 7) === month);
  // transfers between own accounts don't count as spending or income
  const monthSpend = monthTx.filter((t) => t.amount < 0 && isFlow(t)).reduce((s, t) => s - t.amount, 0);
  const monthIn = monthTx.filter((t) => t.amount > 0 && isFlow(t)).reduce((s, t) => s + t.amount, 0);

  const prevKey = shiftMonthKey(month, -1);
  const prevSpend = data.tx
    .filter((t) => t.date.slice(0, 7) === prevKey && t.amount < 0 && isFlow(t))
    .reduce((s, t) => s - t.amount, 0);
  let momFmt = '—';
  let momColor = '#7D8890';
  if (prevSpend > 0 && monthSpend > 0) {
    const pct = ((monthSpend - prevSpend) / prevSpend) * 100;
    momFmt = (pct > 0 ? '+' : '') + pct.toFixed(0) + '%';
    momColor = pct > 0 ? '#F0716E' : ACCENT;
  }

  const byCat: Record<string, number> = {};
  for (const t of monthTx) if (t.amount < 0 && isFlow(t)) byCat[t.category] = (byCat[t.category] || 0) - t.amount;
  const catEntries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const catMax = catEntries.length ? catEntries[0][1] : 1;

  // A filter searches EVERYTHING, not just the selected month — finding "that
  // one Elkjøp purchase" shouldn't require stepping through months.
  const f = filter.trim().toLowerCase();
  const searchAll = f.length > 0;
  const txRows = (searchAll ? sorted : monthTx).filter(
    (t) =>
      !f ||
      t.desc.toLowerCase().includes(f) ||
      (t.account || '').toLowerCase().includes(f) ||
      t.category.toLowerCase().includes(f),
  );
  const shownRows = txRows.slice(0, 300);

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
              fontSize: 16,
              fontWeight: 600,
              minWidth: 130,
              textAlign: 'center',
            }}
          >
            {monthLabel(month)}
          </button>
          <button onClick={() => setMonth(shiftMonthKey(month, 1))} style={navBtn}>
            ›
          </button>
        </div>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: '#5C6B76' }}>SPENT</div>
            <div style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600 }}>{fmtKr(monthSpend)}</div>
          </div>
          <div>
            <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: '#5C6B76' }}>IN</div>
            <div style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600, color: ACCENT }}>{fmtKr(monthIn)}</div>
          </div>
          <div>
            <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: 2, color: '#5C6B76' }}>VS PREV MONTH</div>
            <div style={{ fontFamily: MONO, fontSize: 20, fontWeight: 600, color: momColor }}>{momFmt}</div>
          </div>
        </div>
      </div>

      {catEntries.length > 0 && (
        <div style={panel}>
          <div style={{ ...eyebrow, marginBottom: 16 }}>BY CATEGORY</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {catEntries.map(([name, v]) => (
              <div key={name} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 90px', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 13, color: '#AEB9C2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {name}
                </span>
                <div style={{ height: 14, background: '#0A0D10' }}>
                  <div style={{ width: (v / catMax) * 100 + '%', height: '100%', background: ACCENT, opacity: 0.85 }} />
                </div>
                <span style={{ fontFamily: MONO, fontSize: 13, textAlign: 'right' }}>{fmtKr(v)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            placeholder="Filter by text, account or category…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{
              background: '#11161B',
              border: '1px solid #1E262E',
              color: '#E6EDF3',
              padding: '10px 14px',
              fontSize: 14,
              flex: 1,
              minWidth: 220,
              maxWidth: 400,
            }}
          />
          <button
            className="ghost"
            onClick={() => setAdding((v) => !v)}
            style={{ ...dashedBtn, padding: '10px 16px' }}
          >
            {adding ? '× Close' : '+ Add manually'}
          </button>
          <button
            className="ghost"
            onClick={onExportCsv}
            title="Plaintext CSV of ALL transactions — for spreadsheets; not an encrypted backup"
            style={{ ...ghostBtn, padding: '10px 16px', letterSpacing: 1 }}
          >
            EXPORT CSV
          </button>
        </div>
        {adding && (
          <div style={{ ...panel, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ ...eyebrow, fontSize: 10 }}>DATE</span>
              <input type="date" value={addDate} onChange={(e) => setAddDate(e.target.value)} style={{ ...monoField, colorScheme: 'dark' }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 160 }}>
              <span style={{ ...eyebrow, fontSize: 10 }}>DESCRIPTION</span>
              <input
                value={addDesc}
                onChange={(e) => setAddDesc(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onAdd();
                }}
                placeholder="KONTANT KIOSK"
                style={fieldInput}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: 110 }}>
              <span style={{ ...eyebrow, fontSize: 10 }}>AMOUNT</span>
              <input
                value={addAmount}
                onChange={(e) => setAddAmount(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onAdd();
                }}
                placeholder="149,50"
                style={monoRightField}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ ...eyebrow, fontSize: 10 }}>TYPE</span>
              <select
                value={addKind}
                onChange={(e) => setAddKind(e.target.value as 'expense' | 'income')}
                style={{ background: '#0A0D10', border: '1px solid #2E3A44', color: '#E6EDF3', fontSize: 13, padding: '8px 10px' }}
              >
                <option value="expense">Expense −</option>
                <option value="income">Income +</option>
              </select>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ ...eyebrow, fontSize: 10 }}>ACCOUNT</span>
              <select
                value={addAccount || data.accounts[0]?.name || ''}
                onChange={(e) => setAddAccount(e.target.value)}
                style={{ background: '#0A0D10', border: '1px solid #2E3A44', color: '#E6EDF3', fontSize: 13, padding: '8px 10px' }}
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={onAdd}
              disabled={!addDesc.trim() || !num(addAmount)}
              style={{
                ...primaryBtn,
                padding: '9px 18px',
                fontSize: 12,
                opacity: !addDesc.trim() || !num(addAmount) ? 0.5 : 1,
              }}
            >
              ADD
            </button>
          </div>
        )}
        {ruleMsg && <div style={{ color: ACCENT, fontFamily: MONO, fontSize: 12 }}>{ruleMsg}</div>}
        {searchAll && (
          <div style={{ fontFamily: MONO, fontSize: 11, color: '#5C6B76' }}>
            {txRows.length} match{txRows.length === 1 ? '' : 'es'} across all months
            {txRows.length > shownRows.length ? ' — showing the ' + shownRows.length + ' most recent' : ''}
          </div>
        )}
        <div style={{ background: '#11161B', border: '1px solid #1E262E', overflowX: 'auto' }}>
          {shownRows.map((t) => {
            const editing = t.id === editId;
            return (
            <div
              key={t.id}
              style={{
                display: 'grid',
                // amount right after the description so it stays visible on
                // narrow screens (the row scrolls sideways beyond that)
                gridTemplateColumns: (editing ? '130px' : '76px') + ' minmax(140px,1fr) 110px 130px minmax(100px,140px) 30px',
                minWidth: 620,
                alignItems: 'center',
                gap: 10,
                padding: '9px 16px',
                borderBottom: '1px solid #161C22',
              }}
            >
              {editing ? (
                <>
                  <input
                    type="date"
                    aria-label="Edit date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    onKeyDown={editKeys}
                    style={{ ...monoField, padding: '4px 6px', fontSize: 12, colorScheme: 'dark' }}
                  />
                  <input
                    aria-label="Edit description"
                    value={editDesc}
                    autoFocus
                    onChange={(e) => setEditDesc(e.target.value)}
                    onKeyDown={editKeys}
                    style={{ ...fieldInput, padding: '4px 8px' }}
                  />
                  <input
                    aria-label="Edit amount"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    onKeyDown={editKeys}
                    style={{ ...monoRightField, padding: '4px 8px', fontSize: 12 }}
                  />
                </>
              ) : (
                <>
                  <span
                    onClick={() => startEdit(t)}
                    title="Click to edit"
                    style={{ fontFamily: MONO, fontSize: 12, color: '#5C6B76', cursor: 'text' }}
                  >
                    {searchAll ? fmtDateShort(t.date) : fmtDate(t.date)}
                  </span>
                  <span
                    onClick={() => startEdit(t)}
                    title="Click to edit"
                    style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'text' }}
                  >
                    {t.desc}
                  </span>
                  <span onClick={() => startEdit(t)} title="Click to edit" style={{ ...amtStyle(t.amount), cursor: 'text' }}>
                    {fmtAmt(t.amount)}
                  </span>
                </>
              )}
              <select value={t.category} onChange={(e) => onChangeCategory(t, e.target.value)} style={catSelect}>
                {CATS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span
                style={{
                  fontSize: 11,
                  color: '#5C6B76',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontFamily: MONO,
                }}
              >
                {t.account || ''}
              </span>
              {editing ? (
                <button
                  className="xbtn"
                  title="Save (Enter) — Esc cancels"
                  aria-label="Save changes"
                  onClick={saveEdit}
                  style={{ ...xBtn, color: ACCENT }}
                >
                  ✓
                </button>
              ) : (
                <button
                  className="xbtn"
                  title="Delete"
                  aria-label="Delete transaction"
                  onClick={() => commit({ tx: data.tx.filter((x) => x.id !== t.id) })}
                  style={xBtn}
                >
                  ×
                </button>
              )}
            </div>
            );
          })}
          {txRows.length === 0 && (
            <div style={{ color: '#5C6B76', fontSize: 13, padding: 20 }}>
              {searchAll ? 'No transactions match the filter.' : 'No transactions in this month.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
