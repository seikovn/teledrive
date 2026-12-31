import { describe, it, expect, beforeEach } from "vitest";
import { encryptTdlock, decryptTdlock, passwordStrength, cacheUnlock, getUnlock, lockNow } from "../tdlock";
import { isEncryptedLockEnabled, setEncryptedLockEnabled } from "../lockSettings";

describe("tdlock", () => {
  it("roundtrip preserves data + metadata, hides name", async () => {
    const data = new TextEncoder().encode("hello secret ".repeat(1000));
    const blob = await encryptTdlock(data, { name: "passport.pdf", mime: "application/pdf", size: data.length }, "Correct-Horse-9!");
    expect(new TextDecoder().decode(blob)).not.toContain("passport");
    const out = await decryptTdlock(blob, "Correct-Horse-9!");
    expect(out.meta.name).toBe("passport.pdf");
    expect(out.data).toEqual(data);
  });
  it("wrong password rejected", async () => {
    const blob = await encryptTdlock(new Uint8Array([1,2,3]), { name: "a", mime: "x", size: 3 }, "pw-one-123");
    await expect(decryptTdlock(blob, "pw-two-123")).rejects.toThrow(/Wrong password/);
  });
  it("tamper rejected", async () => {
    const blob = await encryptTdlock(new Uint8Array(100).fill(7), { name: "a", mime: "x", size: 100 }, "pw-one-123");
    blob[blob.length - 1] ^= 0xff;
    await expect(decryptTdlock(blob, "pw-one-123")).rejects.toThrow();
  });
  it("strength + session cache expiry/lockNow", () => {
    expect(passwordStrength("abc").score).toBeLessThan(passwordStrength("Abcdefghij1!").score);
    cacheUnlock("f1", "pw"); expect(getUnlock("f1")).toBe("pw");
    lockNow("f1"); expect(getUnlock("f1")).toBeNull();
  });
});
describe("encrypted lock toggle", () => {
  const store = new Map<string,string>();
  (globalThis as any).localStorage = { getItem:(k:string)=>store.get(k)??null, setItem:(k:string,v:string)=>store.set(k,v) };
  (globalThis as any).window = globalThis; (globalThis as any).dispatchEvent = () => true;
  beforeEach(() => store.clear());
  it("default OFF, opt-in only", () => {
    expect(isEncryptedLockEnabled()).toBe(false);
    setEncryptedLockEnabled(true); expect(isEncryptedLockEnabled()).toBe(true);
    setEncryptedLockEnabled(false); expect(isEncryptedLockEnabled()).toBe(false);
  });
});
