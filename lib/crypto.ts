// Client-side crypto. One PBKDF2 run over the passcode yields 512 bits:
// the first 256 become the AES-GCM key for the data payload (pfd_data_v1),
// the last 256 become the stored verifier (pfd_pass_v2) used to check the
// passcode at unlock. PBKDF2 blocks are independent HMAC chains, so the
// stored verifier reveals nothing about the encryption key, and a stolen
// device/browser profile still requires a full PBKDF2 brute-force per guess.
//
// Legacy: v1 installs stored a plain SHA-256 of the passcode
// (pfd_pass_hash_v1); sha256Hex remains only so unlock can verify once and
// migrate. Because PBKDF2's first 256 bits are identical whether 256 or 512
// bits are requested, payloads encrypted under the old deriveKey() decrypt
// unchanged with deriveSecrets().key given the same salt.

const PBKDF2_ITERATIONS = 310000;

export interface EncryptedPayload {
  v: 2;
  salt: string; // base64
  iv: string; // base64
  ct: string; // base64
}

export interface PassRecord {
  salt: string; // base64
  verifier: string; // hex
}

export interface DerivedSecrets {
  key: CryptoKey;
  verifier: string; // hex
}

export async function sha256Hex(passcode: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pfd:' + passcode));
  return toHex(new Uint8Array(buf));
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromB64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export function newSalt(): string {
  return toB64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function deriveSecrets(passcode: string, saltB64: string): Promise<DerivedSecrets> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64) as BufferSource, iterations: PBKDF2_ITERATIONS },
      base,
      512,
    ),
  );
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32) as BufferSource, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
  return { key, verifier: toHex(bits.slice(32)) };
}

export async function encryptJson(key: CryptoKey, saltB64: string, obj: unknown): Promise<EncryptedPayload> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(obj)),
  );
  return { v: 2, salt: saltB64, iv: toB64(iv), ct: toB64(new Uint8Array(ct)) };
}

export async function decryptJson<T>(key: CryptoKey, payload: EncryptedPayload): Promise<T> {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(payload.iv) as BufferSource },
    key,
    fromB64(payload.ct) as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}
