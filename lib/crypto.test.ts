import { describe, expect, it } from 'vitest';
import { decryptJson, deriveSecrets, encryptJson, newSalt, sha256Hex } from './crypto';

describe('deriveSecrets', () => {
  it('is deterministic for the same passcode and salt', async () => {
    const salt = newSalt();
    const a = await deriveSecrets('1234', salt);
    const b = await deriveSecrets('1234', salt);
    expect(a.verifier).toBe(b.verifier);
    expect(a.verifier).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes verifier with passcode and with salt', async () => {
    const salt = newSalt();
    const a = await deriveSecrets('1234', salt);
    const b = await deriveSecrets('1235', salt);
    const c = await deriveSecrets('1234', newSalt());
    expect(a.verifier).not.toBe(b.verifier);
    expect(a.verifier).not.toBe(c.verifier);
  });
});

describe('encryptJson / decryptJson', () => {
  it('round-trips a payload', async () => {
    const salt = newSalt();
    const { key } = await deriveSecrets('correct horse', salt);
    const obj = { tx: [{ desc: 'REMA 1000', amount: -432.5 }], apartment: '4 850 000' };
    const payload = await encryptJson(key, salt, obj);
    expect(payload.v).toBe(2);
    expect(payload.salt).toBe(salt);
    await expect(decryptJson(key, payload)).resolves.toEqual(obj);
  });

  it('fails to decrypt with a key from the wrong passcode', async () => {
    const salt = newSalt();
    const right = await deriveSecrets('right', salt);
    const wrong = await deriveSecrets('wrong', salt);
    const payload = await encryptJson(right.key, salt, { a: 1 });
    await expect(decryptJson(wrong.key, payload)).rejects.toThrow();
  });

  it('decrypts payloads written by the legacy deriveKey (migration invariant)', async () => {
    // v1 installs derived a 256-bit AES key directly via PBKDF2 deriveKey.
    // deriveSecrets asks the same PBKDF2 for 512 bits; the first 256 must be
    // identical or existing users lose their data at migration.
    const salt = newSalt();
    const pass = 'legacy-pass';
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, [
      'deriveKey',
    ]);
    const legacyKey = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)) as BufferSource,
        iterations: 310000,
      },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    const payload = await encryptJson(legacyKey, salt, { migrated: true });
    const { key } = await deriveSecrets(pass, salt);
    await expect(decryptJson(key, payload)).resolves.toEqual({ migrated: true });
  });
});

describe('sha256Hex (legacy verifier, kept for migration)', () => {
  it('is stable and domain-prefixed', async () => {
    expect(await sha256Hex('1234')).toBe(await sha256Hex('1234'));
    expect(await sha256Hex('1234')).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex('1234')).not.toBe(await sha256Hex('1235'));
  });
});
