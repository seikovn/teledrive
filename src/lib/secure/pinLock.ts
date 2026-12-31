/**
 * PIN lock — lightweight APP-LEVEL lock only.
 * The file on Telegram is NOT encrypted or changed; anyone signed into
 * Telegram can still open it. For real protection use Encrypted lock
 * (AES-GCM, tdlock.ts). Only a salted PBKDF2 hash is stored in metadata,
 * never the PIN itself.
 */
import { cacheUnlock, getUnlock, lockNow } from "./tdlock";
import type { TeleFilePinLock } from "@/lib/types";

export const PIN_ITERATIONS = 310_000;
export const PIN_MIN_LENGTH = 4;

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, base, 256);
  return new Uint8Array(bits);
}

export async function hashPin(pin: string): Promise<TeleFilePinLock> {
  if (!pin || pin.length < PIN_MIN_LENGTH)
    throw new Error(`PIN/password must be at least ${PIN_MIN_LENGTH} characters`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, PIN_ITERATIONS);
  return { v: 1, saltB64: b64(salt), hashB64: b64(hash), iterations: PIN_ITERATIONS };
}

export async function verifyPin(pin: string, stored: TeleFilePinLock): Promise<boolean> {
  if (!pin || stored.v !== 1) return false;
  const iterations = stored.iterations;
  if (iterations < 100_000 || iterations > 5_000_000) return false;
  const actual = await derive(pin, unb64(stored.saltB64), iterations);
  const expected = unb64(stored.hashB64);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

/** Rate limiting: free for first 3 failures, then exponential delay (cap 60s). */
export function pinAttemptDelayMs(failures: number): number {
  if (failures <= 3) return 0;
  return Math.min(60_000, 1000 * 2 ** (failures - 4));
}
const attempts = new Map<string, { failures: number; retryAt: number }>();
export function recordPinFailure(id: string, now = Date.now()): number {
  const failures = (attempts.get(id)?.failures ?? 0) + 1;
  const delay = pinAttemptDelayMs(failures);
  attempts.set(id, { failures, retryAt: now + delay });
  return delay;
}
export function pinRetryAfterMs(id: string, now = Date.now()): number {
  const a = attempts.get(id);
  return a ? Math.max(0, a.retryAt - now) : 0;
}
export function clearPinFailures(id: string): void { attempts.delete(id); }

/** Session unlock (5 min, memory only — stores a flag, never the PIN). */
const key = (id: string) => `pin:${id}`;
export function cachePinUnlock(id: string): void { cacheUnlock(key(id), "1"); }
export function isPinUnlocked(id: string): boolean { return getUnlock(key(id)) !== null; }
export function pinLockNow(id: string): void { lockNow(key(id)); }
