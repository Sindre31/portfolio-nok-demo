'use client';

import { CSSProperties, useEffect, useRef, useState } from 'react';
import { Data, buildDemoSeed, compactHistory, debtsTotal, num, propertyValue } from '@/lib/finance';
import { decryptJson, deriveSecrets, encryptJson, newSalt, sha256Hex, EncryptedPayload, PassRecord } from '@/lib/crypto';
import { ACCENT, MONO } from './ui';
import LockScreen from './LockScreen';
import OverviewView from './OverviewView';
import TransactionsView from './TransactionsView';
import ExpensesView from './ExpensesView';
import ImportView, { PreviewRow } from './ImportView';
import AssetsView from './AssetsView';

const KEY = 'pfd_data_v1';
const PASSKEY = 'pfd_pass_hash_v1'; // legacy plain SHA-256, migrated to PASSKEY2 at unlock
const PASSKEY2 = 'pfd_pass_v2'; // salted PBKDF2 verifier record
const BACKUP_APP = 'portfolio-nok';

type View = 'overview' | 'transactions' | 'expenses' | 'import' | 'assets';

const AUTO_LOCK_MS = 10 * 60 * 1000;

const defaultAccounts = (): Data['accounts'] => [
  { id: 'a1', name: 'SBM Checking', balance: '' },
  { id: 'a2', name: 'SBM Savings', balance: '' },
  { id: 'a3', name: 'SBM Credit Card', balance: '' },
  { id: 'a4', name: 'Trumf Visa', balance: '' },
];

const emptyData = (): Data => ({
  tx: [],
  accounts: defaultAccounts(),
  shares: [],
  debts: [],
  catRules: [],
  apartment: '',
  apartmentBuy: { price: '', year: '', sqm: '', address: '', type: '00' },
  houseIndex: null,
  history: [],
  budgets: {},
  lastBackup: '',
  lastQuotes: '',
});

const normalize = (p: Partial<Data> | null | undefined): Data => ({
  tx: p?.tx || [],
  accounts: p?.accounts && p.accounts.length ? p.accounts : defaultAccounts(),
  shares: (p?.shares || []).map((s) => ({ ...s, cost: s.cost || '' })),
  debts: (p?.debts || []).map((d) => ({ ...d, rate: d.rate || '', payment: d.payment || '' })),
  catRules: p?.catRules || [],
  apartment: p?.apartment || '',
  apartmentBuy: { price: '', year: '', sqm: '', address: '', type: '00', ...(p?.apartmentBuy || {}) },
  houseIndex: p?.houseIndex || null,
  history: p?.history || [],
  budgets: p?.budgets || {},
  lastBackup: p?.lastBackup || '',
  lastQuotes: p?.lastQuotes || '',
});

// On every persisted change, upsert today's net-worth snapshot (one per day),
// skipping while net worth is 0 and history is empty.
const withSnapshot = (d: Data): Data => {
  const bank = d.accounts.reduce((s, a) => s + num(a.balance), 0);
  const sh = d.shares.reduce((s, x) => s + num(x.qty) * num(x.price), 0);
  const apt = propertyValue(d);
  const debt = debtsTotal(d.debts);
  const net = bank + sh + apt - debt;
  let history = d.history || [];
  if (net !== 0 || history.length) {
    const today = new Date().toISOString().slice(0, 10);
    history = compactHistory(
      history.filter((h) => h.date !== today).concat([{ date: today, net, bank, shares: sh, property: apt, debt }]),
    );
  }
  return { ...d, history };
};

export default function FinanceTerminal() {
  const [loaded, setLoaded] = useState(false);
  const [locked, setLocked] = useState(true);
  const [setupMode, setSetupMode] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState('');
  const [busy, setBusy] = useState(false);

  const [view, setView] = useState<View>('overview');
  const [data, setData] = useState<Data>(emptyData);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [filter, setFilter] = useState('');

  // import draft — lives here so it survives tab switches
  const [importText, setImportText] = useState('');
  const [importAccount, setImportAccount] = useState('');
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [importMsg, setImportMsg] = useState('');

  const keyRef = useRef<CryptoKey | null>(null);
  const saltRef = useRef<string>('');

  useEffect(() => {
    setSetupMode(!localStorage.getItem(PASSKEY) && !localStorage.getItem(PASSKEY2));
    setLoaded(true);
    // Offline app shell (production only — caching would fight next dev).
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  const persist = async (d: Data) => {
    if (!keyRef.current) return;
    const payload = await encryptJson(keyRef.current, saltRef.current, d);
    localStorage.setItem(KEY, JSON.stringify(payload));
  };

  const commit = (patch: Partial<Data>) => {
    const next = withSnapshot({ ...data, ...patch });
    setData(next);
    void persist(next);
  };

  // ---- lock / unlock ----
  const doSubmit = async () => {
    if (busy) return;
    const p = passInput;
    setBusy(true);
    try {
      if (setupMode) {
        if (p.length < 4) {
          setPassError('Min 4 characters');
          return;
        }
        saltRef.current = newSalt();
        const s = await deriveSecrets(p, saltRef.current);
        keyRef.current = s.key;
        localStorage.setItem(PASSKEY2, JSON.stringify({ salt: saltRef.current, verifier: s.verifier }));
        // migrate any pre-existing plaintext payload (v1 prototype format);
        // on the public demo deployment, an untouched first run seeds fake
        // sample data (the same generator behind the "Load demo data"
        // button) instead of starting empty.
        let d =
          process.env.NEXT_PUBLIC_DEMO === 'true'
            ? normalize({ ...emptyData(), ...buildDemoSeed(new Date().toISOString().slice(0, 7)) })
            : emptyData();
        try {
          const raw = localStorage.getItem(KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (!parsed.ct) d = normalize(parsed);
          }
        } catch {}
        setData(d);
        setImportAccount(d.accounts[0]?.name || '');
        await persist(d);
        setLocked(false);
        setSetupMode(false);
        setPassInput('');
        setPassError('');
      } else {
        const rawPayload = localStorage.getItem(KEY);
        const parsed = rawPayload ? JSON.parse(rawPayload) : null;
        const isEncrypted = parsed && parsed.v === 2 && parsed.ct;
        const recRaw = localStorage.getItem(PASSKEY2);
        if (recRaw) {
          const rec = JSON.parse(recRaw) as PassRecord;
          const s = await deriveSecrets(p, rec.salt);
          if (s.verifier !== rec.verifier) {
            setPassError('Wrong passcode');
            setPassInput('');
            return;
          }
          saltRef.current = rec.salt;
          keyRef.current = s.key;
        } else {
          // legacy verifier: check the plain SHA-256 once, then migrate to
          // the salted PBKDF2 record (reusing the payload's salt so the
          // existing ciphertext still decrypts)
          const h = await sha256Hex(p);
          if (h !== localStorage.getItem(PASSKEY)) {
            setPassError('Wrong passcode');
            setPassInput('');
            return;
          }
          saltRef.current = isEncrypted ? parsed.salt : newSalt();
          const s = await deriveSecrets(p, saltRef.current);
          keyRef.current = s.key;
          localStorage.setItem(PASSKEY2, JSON.stringify({ salt: saltRef.current, verifier: s.verifier }));
          localStorage.removeItem(PASSKEY);
        }
        let d = emptyData();
        if (parsed) {
          if (isEncrypted) {
            if (parsed.salt !== saltRef.current) {
              // payload written under another salt (e.g. hand-restored file):
              // decrypt with its own salt, then persist re-keys it to ours
              const alt = await deriveSecrets(p, parsed.salt);
              d = normalize(await decryptJson<Data>(alt.key, parsed as EncryptedPayload));
              await persist(d);
            } else {
              d = normalize(await decryptJson<Data>(keyRef.current, parsed as EncryptedPayload));
            }
          } else {
            d = normalize(parsed);
            await persist(d);
          }
        }
        // Record today's net-worth point on every unlock, so the history
        // gets a snapshot for each day the app is opened — not only for
        // days something was edited.
        const snapped = withSnapshot(d);
        setData(snapped);
        void persist(snapped);
        setImportAccount((prev) => prev || d.accounts[0]?.name || '');
        setLocked(false);
        setPassInput('');
        setPassError('');
      }
    } catch {
      setPassError('Could not decrypt data');
      setPassInput('');
    } finally {
      setBusy(false);
    }
  };

  // Locking drops the key AND the decrypted data (plus the plaintext import
  // draft) — unlock re-decrypts from localStorage, so nothing is lost.
  const onLock = () => {
    keyRef.current = null;
    setData(emptyData());
    setImportText('');
    setPreview(null);
    setImportMsg('');
    setView('overview');
    setLocked(true);
    setPassInput('');
    setPassError('');
  };

  // Change the passcode in place: verify the current one, derive a fresh
  // salt + key for the new one, re-encrypt the payload and replace the
  // verifier record. Returns '' on success, an error message otherwise.
  const onChangePass = async (current: string, next: string): Promise<string> => {
    if (next.length < 4) return 'New passcode: min 4 characters';
    const recRaw = localStorage.getItem(PASSKEY2);
    if (!recRaw) return 'No passcode record found';
    const rec = JSON.parse(recRaw) as PassRecord;
    const cur = await deriveSecrets(current, rec.salt);
    if (cur.verifier !== rec.verifier) return 'Wrong current passcode';
    const salt = newSalt();
    const s = await deriveSecrets(next, salt);
    const payload = await encryptJson(s.key, salt, data);
    localStorage.setItem(KEY, JSON.stringify(payload));
    localStorage.setItem(PASSKEY2, JSON.stringify({ salt, verifier: s.verifier }));
    saltRef.current = salt;
    keyRef.current = s.key;
    return '';
  };

  // Auto-lock after 10 minutes without input — the key only lives in memory,
  // so locking is just dropping it.
  useEffect(() => {
    if (locked) return;
    let last = Date.now();
    const bump = () => {
      last = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    for (const e of events) window.addEventListener(e, bump, { passive: true });
    const timer = window.setInterval(() => {
      if (Date.now() - last >= AUTO_LOCK_MS) onLock();
    }, 30_000);
    return () => {
      for (const e of events) window.removeEventListener(e, bump);
      window.clearInterval(timer);
    };
  }, [locked]);

  // ---- backup / restore ----
  // The backup file contains exactly what localStorage holds: the AES-GCM
  // encrypted payload plus the PBKDF2 verifier record. It is useless without
  // the passcode, and restoring it also restores that passcode.
  const onExportBackup = async () => {
    if (!keyRef.current) return;
    const exported = new Date().toISOString().slice(0, 10);
    // Record the export date inside the data itself (it drives the backup
    // reminder on the Overview tab), so the backup file also carries it.
    const next = { ...data, lastBackup: exported };
    const payload = await encryptJson(keyRef.current, saltRef.current, next);
    const pass = JSON.parse(localStorage.getItem(PASSKEY2) || 'null');
    const blob = new Blob([JSON.stringify({ app: BACKUP_APP, v: 2, exported, pass, payload })], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'portfolio-nok-backup-' + exported + '.json';
    a.click();
    URL.revokeObjectURL(url);
    setData(next);
    localStorage.setItem(KEY, JSON.stringify(payload));
  };

  const onRestoreFile = async (file: File, onError: (msg: string) => void) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (
        parsed?.app !== BACKUP_APP ||
        !parsed.payload?.ct ||
        !parsed.payload?.salt ||
        !parsed.pass?.salt ||
        !parsed.pass?.verifier
      ) {
        onError('Not a Portfolio//NOK backup file');
        return;
      }
      localStorage.setItem(KEY, JSON.stringify(parsed.payload));
      localStorage.setItem(PASSKEY2, JSON.stringify(parsed.pass));
      localStorage.removeItem(PASSKEY);
      location.reload();
    } catch {
      onError('Could not read the backup file');
    }
  };

  const onWipe = () => {
    localStorage.removeItem(KEY);
    localStorage.removeItem(PASSKEY);
    localStorage.removeItem(PASSKEY2);
    location.reload();
  };

  // ---- demo data ----
  const onLoadDemo = () => commit(buildDemoSeed(month));

  if (!loaded) return null;

  if (locked) {
    return (
      <LockScreen
        setupMode={setupMode}
        passInput={passInput}
        passError={passError}
        onPassChange={(v) => {
          setPassInput(v);
          setPassError('');
        }}
        onSubmit={doSubmit}
        onRestoreFile={(f) => void onRestoreFile(f, setPassError)}
      />
    );
  }

  const TABS: Array<[View, string]> = [
    ['overview', 'Overview'],
    ['transactions', 'Transactions'],
    ['expenses', 'Expenses'],
    ['import', 'Import'],
    ['assets', 'Assets'],
  ];
  const tabBase: CSSProperties = {
    background: 'none',
    border: 'none',
    padding: '16px 14px',
    fontSize: 13,
    cursor: 'pointer',
    fontFamily: MONO,
    letterSpacing: 0.5,
    borderBottom: '2px solid transparent',
    whiteSpace: 'nowrap' as const,
    flexShrink: 0,
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ borderBottom: '1px solid #1E262E', background: '#0D1114', position: 'sticky', top: 0, zIndex: 10 }}>
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '0 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: 2, color: ACCENT, padding: '16px 0', fontWeight: 600 }}>
            PORTFOLIO://NOK
          </div>
          <div className="tabsrow" style={{ display: 'flex', gap: 2, flex: 1, minWidth: 280, overflowX: 'auto' }}>
            {TABS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setView(id)}
                style={
                  view === id
                    ? { ...tabBase, color: '#E6EDF3', borderBottom: '2px solid ' + ACCENT }
                    : { ...tabBase, color: '#5C6B76' }
                }
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="ghost"
            onClick={onLock}
            style={{
              background: 'none',
              border: '1px solid #2E3A44',
              color: '#7D8890',
              padding: '6px 14px',
              fontSize: 12,
              fontFamily: MONO,
              cursor: 'pointer',
              letterSpacing: 1,
              marginLeft: 'auto',
            }}
          >
            LOCK
          </button>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '28px 20px 80px', width: '100%' }}>
        {view === 'overview' && <OverviewView data={data} month={month} onLoadDemo={onLoadDemo} onGoAssets={() => setView('assets')} />}
        {view === 'transactions' && (
          <TransactionsView data={data} month={month} setMonth={setMonth} filter={filter} setFilter={setFilter} commit={commit} />
        )}
        {view === 'expenses' && <ExpensesView data={data} month={month} setMonth={setMonth} commit={commit} />}
        {view === 'import' && (
          <ImportView
            data={data}
            commit={commit}
            importText={importText}
            setImportText={setImportText}
            importAccount={importAccount}
            setImportAccount={setImportAccount}
            preview={preview}
            setPreview={setPreview}
            importMsg={importMsg}
            setImportMsg={setImportMsg}
          />
        )}
        {view === 'assets' && (
          <AssetsView
            data={data}
            commit={commit}
            onExportBackup={onExportBackup}
            onRestoreFile={onRestoreFile}
            onWipe={onWipe}
            onChangePass={onChangePass}
          />
        )}
      </div>
    </div>
  );
}
