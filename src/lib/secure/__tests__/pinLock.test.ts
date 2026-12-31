import { describe, it, expect, beforeEach } from "vitest";
import { hashPin, verifyPin, pinAttemptDelayMs, recordPinFailure,
  pinRetryAfterMs, clearPinFailures, cachePinUnlock, isPinUnlocked, pinLockNow } from "../pinLock";
import { isPinLockEnabled, setPinLockEnabled } from "../lockSettings";

describe("pinLock", () => {
  it("hash stores no plaintext, verify accepts correct PIN only", async () => {
    const stored = await hashPin("1357-secret");
    expect(JSON.stringify(stored)).not.toContain("1357");
    expect(stored.saltB64).toBeTruthy();
    expect(await verifyPin("1357-secret", stored)).toBe(true);
    expect(await verifyPin("9999", stored)).toBe(false);
    expect(await verifyPin("", stored)).toBe(false);
  });
  it("same PIN hashes differently per item (random salt)", async () => {
    const a = await hashPin("1234"); const b = await hashPin("1234");
    expect(a.hashB64).not.toBe(b.hashB64);
    expect(await verifyPin("1234", a)).toBe(true);
    expect(await verifyPin("1234", b)).toBe(true);
  });
  it("rejects too-short PIN", async () => {
    await expect(hashPin("12")).rejects.toThrow(/at least/);
  });
  it("rate limit: free first 3, then exponential delay capped 60s", () => {
    expect(pinAttemptDelayMs(1)).toBe(0);
    expect(pinAttemptDelayMs(3)).toBe(0);
    expect(pinAttemptDelayMs(4)).toBe(1000);
    expect(pinAttemptDelayMs(5)).toBe(2000);
    expect(pinAttemptDelayMs(20)).toBe(60_000);
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) recordPinFailure("f1", t0);
    expect(pinRetryAfterMs("f1", t0)).toBe(1000);
    expect(pinRetryAfterMs("f1", t0 + 1001)).toBe(0);
    clearPinFailures("f1");
    expect(pinRetryAfterMs("f1", t0)).toBe(0);
  });
  it("session unlock + lock now", () => {
    cachePinUnlock("f2"); expect(isPinUnlocked("f2")).toBe(true);
    pinLockNow("f2"); expect(isPinUnlocked("f2")).toBe(false);
  });
});
describe("pin lock toggle", () => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
  (globalThis as any).window = globalThis; (globalThis as any).dispatchEvent = () => true;
  beforeEach(() => store.clear());
  it("default OFF, opt-in only", () => {
    expect(isPinLockEnabled()).toBe(false);
    setPinLockEnabled(true); expect(isPinLockEnabled()).toBe(true);
    setPinLockEnabled(false); expect(isPinLockEnabled()).toBe(false);
  });
});
