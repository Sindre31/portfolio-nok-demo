'use client';

import { useRef } from 'react';
import { CATS, Data, Tx, categorizeWith, dupeKey, fmtAmt, fmtDateShort, parseLines, uid } from '@/lib/finance';
import { ACCENT, MONO, amtStyle, catSelect, eyebrow, ghostBtn, panel, primaryBtn, xBtn } from './ui';

export interface PreviewRow {
  pid: string;
  date: string;
  desc: string;
  amount: number;
  category: string;
}

// Draft state lives in the parent so a half-finished paste survives
// switching tabs.
interface Props {
  data: Data;
  commit: (patch: Partial<Data>) => void;
  importText: string;
  setImportText: (v: string) => void;
  importAccount: string;
  setImportAccount: (v: string) => void;
  preview: PreviewRow[] | null;
  setPreview: (rows: PreviewRow[] | null) => void;
  importMsg: string;
  setImportMsg: (v: string) => void;
}

export default function ImportView({
  data,
  commit,
  importText,
  setImportText,
  importAccount,
  setImportAccount,
  preview,
  setPreview,
  importMsg,
  setImportMsg,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dupeSet = new Set(data.tx.map(dupeKey));
  const previewRows = preview || [];
  const newCount = previewRows.filter((p) => !dupeSet.has(dupeKey(p))).length;

  const parseText = (text: string) => {
    const rows = parseLines(text).map((r) => ({ ...r, pid: uid(), category: categorizeWith(data.catRules, r.desc, r.amount) }));
    setPreview(rows);
    setImportMsg(rows.length ? '' : 'No transactions found — each line needs a date and an amount.');
  };

  const onParse = () => parseText(importText);

  // CSV/text file → same pipeline as a paste: load into the textarea (so it
  // can still be inspected/edited) and parse right away.
  const onFile = async (f: File) => {
    try {
      const text = await f.text();
      setImportText(text);
      parseText(text);
    } catch {
      setImportMsg('Could not read the file');
    }
  };

  const onConfirmImport = () => {
    const fresh: Tx[] = previewRows
      .filter((p) => !dupeSet.has(dupeKey(p)))
      .map((p) => ({ id: uid(), date: p.date, desc: p.desc, amount: p.amount, category: p.category, account: importAccount }));
    commit({ tx: [...data.tx, ...fresh] });
    setPreview(null);
    setImportText('');
    setImportMsg('Imported ' + fresh.length + ' transactions ✓');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860 }}>
      <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={eyebrow}>PASTE TRANSACTIONS</div>
        <div style={{ fontSize: 13, color: '#7D8890', lineHeight: 1.6 }}>
          Copy rows from your online bank, or open a PDF statement, select all (Ctrl/Cmd+A), copy, and paste below. Any
          line containing a date and an amount is picked up — extra text and running-balance columns are ignored. Works
          with Sparebanken Møre and Trumf exports.
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: '#AEB9C2' }}>Account:</span>
          <select
            value={importAccount}
            onChange={(e) => setImportAccount(e.target.value)}
            style={{ background: '#0A0D10', border: '1px solid #2E3A44', color: '#E6EDF3', fontSize: 13, padding: '8px 10px' }}
          >
            {data.accounts.map((a) => (
              <option key={a.id} value={a.name}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <textarea
          value={importText}
          onChange={(e) => {
            setImportText(e.target.value);
            setImportMsg('');
          }}
          placeholder={'01.06.2026  REMA 1000 MOA  -432,50\n02.06.2026  VIPPS*OLA  -250,00\n…'}
          rows={10}
          style={{
            background: '#0A0D10',
            border: '1px solid #2E3A44',
            color: '#E6EDF3',
            padding: 12,
            fontSize: 13,
            fontFamily: MONO,
            width: '100%',
            resize: 'vertical',
            lineHeight: 1.6,
          }}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void onFile(f);
          }}
        />
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button onClick={onParse} style={{ ...primaryBtn, padding: '10px 22px', fontSize: 13 }}>
            PARSE
          </button>
          <button className="ghost" onClick={() => fileInputRef.current?.click()} style={{ ...ghostBtn, padding: '10px 16px', letterSpacing: 1 }}>
            …OR CHOOSE CSV / TEXT FILE
          </button>
        </div>
      </div>

      {previewRows.length > 0 && (
        <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={eyebrow}>
              PREVIEW · {previewRows.length} PARSED · {newCount} NEW
            </div>
            <button
              onClick={() =>
                setPreview(
                  previewRows.map((p) => ({ ...p, amount: -p.amount, category: categorizeWith(data.catRules, p.desc, -p.amount) })),
                )
              }
              style={{ ...ghostBtn, padding: '6px 12px' }}
            >
              Flip all signs ±
            </button>
          </div>
          <div style={{ maxHeight: 340, overflow: 'auto', border: '1px solid #161C22' }}>
            {previewRows.map((p) => {
              const isDupe = dupeSet.has(dupeKey(p));
              return (
                <div
                  key={p.pid}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '70px minmax(120px,1fr) 130px 100px 44px 26px',
                    minWidth: 520,
                    alignItems: 'center',
                    gap: 10,
                    padding: '7px 12px',
                    borderBottom: '1px solid #161C22',
                    opacity: isDupe ? 0.45 : 1,
                  }}
                >
                  <span style={{ fontFamily: MONO, fontSize: 12, color: '#5C6B76' }}>{fmtDateShort(p.date)}</span>
                  <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.desc}</span>
                  <select
                    value={p.category}
                    onChange={(e) => setPreview(previewRows.map((x) => (x.pid === p.pid ? { ...x, category: e.target.value } : x)))}
                    style={{ ...catSelect, width: undefined, padding: '3px 6px' }}
                  >
                    {CATS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <span style={amtStyle(p.amount)}>{fmtAmt(p.amount)}</span>
                  <span style={{ fontFamily: MONO, fontSize: 10, color: '#B7935B' }}>{isDupe ? 'DUPE' : ''}</span>
                  <button
                    className="xbtn"
                    title="Remove row"
                    aria-label="Remove row"
                    onClick={() => setPreview(previewRows.filter((x) => x.pid !== p.pid))}
                    style={xBtn}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
          <button onClick={onConfirmImport} style={{ ...primaryBtn, padding: 12, fontSize: 14 }}>
            IMPORT {newCount} TRANSACTIONS
          </button>
        </div>
      )}
      {importMsg && <div style={{ color: ACCENT, fontFamily: MONO, fontSize: 13 }}>{importMsg}</div>}
    </div>
  );
}
