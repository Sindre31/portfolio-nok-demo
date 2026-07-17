// Shared look & feel for all views — extracted verbatim from the original
// single-file FinanceTerminal.

import { CSSProperties } from 'react';

export const ACCENT = '#34D399';
export const MONO = 'var(--font-mono), monospace';

export const panel: CSSProperties = { background: '#11161B', border: '1px solid #1E262E', padding: 20 };
export const eyebrow: CSSProperties = { fontFamily: MONO, fontSize: 11, letterSpacing: 2, color: '#5C6B76' };
export const fieldInput: CSSProperties = {
  background: '#0A0D10',
  border: '1px solid #2E3A44',
  color: '#E6EDF3',
  padding: '8px 10px',
  fontSize: 13,
};
export const monoField: CSSProperties = { ...fieldInput, fontFamily: MONO };
export const monoRightField: CSSProperties = { ...monoField, textAlign: 'right' };
export const catSelect: CSSProperties = {
  background: '#0A0D10',
  border: '1px solid #2E3A44',
  color: '#AEB9C2',
  fontSize: 12,
  padding: '4px 6px',
  width: '100%',
};
export const xBtn: CSSProperties = {
  background: 'none',
  border: 'none',
  color: '#3A4650',
  cursor: 'pointer',
  fontSize: 14,
};
export const dashedBtn: CSSProperties = {
  background: 'none',
  border: '1px dashed #2E3A44',
  color: '#7D8890',
  padding: 8,
  fontSize: 12,
  cursor: 'pointer',
  fontFamily: MONO,
};
export const primaryBtn: CSSProperties = {
  background: ACCENT,
  color: '#0A0D10',
  border: 'none',
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: MONO,
  letterSpacing: 1,
};
export const ghostBtn: CSSProperties = {
  background: 'none',
  border: '1px solid #2E3A44',
  color: '#7D8890',
  fontSize: 12,
  cursor: 'pointer',
  fontFamily: MONO,
};

const negAmt: CSSProperties = {
  fontFamily: MONO,
  fontSize: 13,
  textAlign: 'right',
  color: '#E6EDF3',
  whiteSpace: 'nowrap',
};
const posAmt: CSSProperties = { ...negAmt, color: ACCENT };
export const amtStyle = (n: number) => (n > 0 ? posAmt : negAmt);
