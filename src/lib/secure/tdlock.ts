/**
 * TDLOCK1 — per-file / per-folder password encryption.
 * AES-256-GCM, PBKDF2-SHA256 (310k), per-file random salt + base IV.
 * Layout: magic(7) ver(1) iterations(u32be) saltLen(1) salt iv(12)
 *         then frames: plainLen(u32be) ciphertext(plainLen+16 tag)
 * Frame 0 plaintext = JSON metadata {name,mime,size}; rest = data chunks.
 * Frame IV = base IV with last 4 bytes XOR frame index.
 */
export const TDLOCK_ITERATIONS = 310_000;
export const TDLOCK_CHUNK = 1024 * 1024;
export const TDLOCK_WARN_BYTES = 200 * 1024 * 1024;
const MAGIC = new TextEncoder().encode("TDLOCK1");

export interface TdlockMeta { name: string; mime: string; size: number }
export class TdlockError extends Error {}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new TdlockError("WebCrypto unavailable");
  return s;
}
async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function frameIv(baseIv: Uint8Array, index: number): Uint8Array {
  const iv = new Uint8Array(baseIv);
  const dv = new DataView(iv.buffer);
  dv.setUint32(8, (dv.getUint32(8) ^ index) >>> 0);
  return iv;
}
async function encryptFrame(key: CryptoKey, baseIv: Uint8Array, index: number, plain: Uint8Array): Promise<Uint8Array> {
  const ct = new Uint8Array(await subtle().encrypt(
    { name: "AES-GCM", iv: frameIv(baseIv, index) as BufferSource }, key, plain as BufferSource));
  const out = new Uint8Array(4 + ct.length);
  new DataView(out.buffer).setUint32(0, plain.length);
  out.set(ct, 4);
  return out;
}

export async function encryptTdlock(data: Uint8Array, meta: TdlockMeta, password: string): Promise<Uint8Array> {
  if (!password) throw new TdlockError("Password required");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const baseIv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, TDLOCK_ITERATIONS);
  const header = new Uint8Array(7 + 1 + 4 + 1 + salt.length + 12);
  header.set(MAGIC, 0); header[7] = 1;
  new DataView(header.buffer).setUint32(8, TDLOCK_ITERATIONS);
  header[12] = salt.length; header.set(salt, 13); header.set(baseIv, 13 + salt.length);
  const parts: Uint8Array[] = [header];
  parts.push(await encryptFrame(key, baseIv, 0, new TextEncoder().encode(JSON.stringify(meta))));
  let idx = 1;
  for (let off = 0; off < data.length || (data.length === 0 && idx === 1); off += TDLOCK_CHUNK, idx++) {
    parts.push(await encryptFrame(key, baseIv, idx, data.subarray(off, Math.min(data.length, off + TDLOCK_CHUNK))));
    if (data.length === 0) break;
  }
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total); let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

export async function decryptTdlock(blob: Uint8Array, password: string): Promise<{ meta: TdlockMeta; data: Uint8Array }> {
  if (blob.length < 13 + 12 || MAGIC.some((b, i) => blob[i] !== b) || blob[7] !== 1)
    throw new TdlockError("Not a TDLOCK file");
  const iterations = new DataView(blob.buffer, blob.byteOffset).getUint32(8);
  if (iterations < 100_000 || iterations > 5_000_000) throw new TdlockError("Invalid KDF parameters");
  const saltLen = blob[12];
  const salt = blob.subarray(13, 13 + saltLen);
  const baseIv = blob.subarray(13 + saltLen, 13 + saltLen + 12);
  const key = await deriveKey(password, salt, iterations);
  let pos = 13 + saltLen + 12, idx = 0;
  const plains: Uint8Array[] = [];
  while (pos < blob.length) {
    if (pos + 4 > blob.length) throw new TdlockError("Truncated file");
    const plainLen = new DataView(blob.buffer, blob.byteOffset + pos).getUint32(0);
    const ctLen = plainLen + 16;
    if (pos + 4 + ctLen > blob.length) throw new TdlockError("Truncated file");
    try {
      plains.push(new Uint8Array(await subtle().decrypt(
        { name: "AES-GCM", iv: frameIv(baseIv, idx) as BufferSource }, key,
        blob.subarray(pos + 4, pos + 4 + ctLen) as BufferSource)));
    } catch { throw new TdlockError(idx === 0 ? "Wrong password" : "File corrupted or tampered"); }
    pos += 4 + ctLen; idx++;
  }
  if (plains.length < 2) throw new TdlockError("Truncated file");
  let meta: TdlockMeta;
  try { meta = JSON.parse(new TextDecoder().decode(plains[0])); } catch { throw new TdlockError("Corrupt metadata"); }
  const dataParts = plains.slice(1);
  const data = new Uint8Array(dataParts.reduce((n, p) => n + p.length, 0));
  let p = 0; for (const part of dataParts) { data.set(part, p); p += part.length; }
  if (data.length !== meta.size) throw new TdlockError("Size mismatch — file corrupted");
  return { meta, data };
}

export function passwordStrength(pw: string): { score: 0|1|2|3|4; label: string } {
  let s = 0;
  if (pw.length >= 8) s++; if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  const labels = ["Very weak","Weak","Fair","Strong","Very strong"];
  return { score: Math.min(4, s) as 0|1|2|3|4, label: labels[Math.min(4, s)] };
}

/** Session unlock cache: passwords in memory only, auto-expire. */
const session = new Map<string, { password: string; expires: number }>();
export const UNLOCK_TTL_MS = 5 * 60 * 1000;
export function cacheUnlock(id: string, password: string, ttlMs = UNLOCK_TTL_MS): void {
  session.set(id, { password, expires: Date.now() + ttlMs });
}
export function getUnlock(id: string): string | null {
  const e = session.get(id);
  if (!e) return null;
  if (Date.now() > e.expires) { session.delete(id); return null; }
  return e.password;
}
export function lockNow(id?: string): void { id ? session.delete(id) : session.clear(); }
export function isUnlocked(id: string): boolean { return getUnlock(id) !== null; }
