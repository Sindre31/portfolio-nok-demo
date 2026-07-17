'use client';

import { useRef } from 'react';
import { MONO, primaryBtn } from './ui';

interface Props {
  setupMode: boolean;
  passInput: string;
  passError: string;
  onPassChange: (v: string) => void;
  onSubmit: () => void;
  onRestoreFile: (file: File) => void;
}

export default function LockScreen({ setupMode, passInput, passError, onPassChange, onSubmit, onRestoreFile }: Props) {
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div
        style={{
          width: '100%',
          maxWidth: 380,
          background: '#11161B',
          border: '1px solid #1E262E',
          padding: '36px 32px',
          animation: 'fadeIn 0.3s ease',
        }}
      >
        <div style={{ fontFamily: MONO, fontSize: 12, letterSpacing: 2, color: '#5C6B76', marginBottom: 6 }}>
          PORTFOLIO://NOK
        </div>
        {process.env.NEXT_PUBLIC_DEMO === 'true' && (
          <div
            style={{
              fontFamily: MONO,
              fontSize: 11,
              letterSpacing: 1,
              color: '#1a1a1a',
              background: '#E8B84B',
              display: 'inline-block',
              padding: '3px 8px',
              marginBottom: 12,
            }}
          >
            DEMO — fiktive data, ingenting lagres på server
          </div>
        )}
        <div style={{ fontSize: 22, fontWeight: 600, marginBottom: 24 }}>
          {setupMode ? 'Set a passcode' : 'Unlock'}
        </div>
        <input
          type="password"
          placeholder="Passcode"
          value={passInput}
          autoFocus
          onChange={(e) => onPassChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSubmit();
          }}
          style={{
            width: '100%',
            background: '#0A0D10',
            border: '1px solid #2E3A44',
            color: '#E6EDF3',
            padding: '12px 14px',
            fontSize: 16,
            fontFamily: MONO,
            letterSpacing: 3,
          }}
        />
        {passError && <div style={{ color: '#F0716E', fontSize: 13, marginTop: 10, fontFamily: MONO }}>{passError}</div>}
        <button onClick={onSubmit} style={{ ...primaryBtn, width: '100%', marginTop: 18, padding: 12, fontSize: 14 }}>
          {setupMode ? 'SET & UNLOCK' : 'UNLOCK'}
        </button>
        <div style={{ color: '#5C6B76', fontSize: 12, marginTop: 20, lineHeight: 1.5 }}>
          All data is stored only in this browser. Nothing is sent to a server. No names or addresses are stored
          anywhere.
          {process.env.NEXT_PUBLIC_DEMO === 'true' && setupMode && (
            <> Pick any passcode — this demo loads with fictional sample data already filled in.</>
          )}
        </div>
        {setupMode && (
          <>
            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onRestoreFile(f);
              }}
            />
            <button
              className="ghost"
              onClick={() => restoreInputRef.current?.click()}
              style={{
                background: 'none',
                border: 'none',
                color: '#7D8890',
                padding: 0,
                marginTop: 14,
                fontSize: 12,
                fontFamily: MONO,
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Restore from a backup file instead →
            </button>
          </>
        )}
      </div>
    </div>
  );
}
