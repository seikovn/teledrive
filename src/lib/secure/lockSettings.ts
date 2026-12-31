/** Encrypted-lock feature toggle. Default OFF; never auto-locks anything.
 * Turning off only hides lock UI — encrypted items stay decryptable. */
const KEY = "teledrive_encrypted_lock_enabled";
export function isEncryptedLockEnabled(): boolean {
  try { return localStorage.getItem(KEY) === "true"; } catch { return false; }
}
export function setEncryptedLockEnabled(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "true" : "false"); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent("teledrive:encrypted-lock-toggle", { detail: on }));
}
import { useEffect, useState } from "react";
export function useEncryptedLockEnabled(): boolean {
  const [on, setOn] = useState(isEncryptedLockEnabled);
  useEffect(() => {
    const h = () => setOn(isEncryptedLockEnabled());
    window.addEventListener("teledrive:encrypted-lock-toggle", h);
    return () => window.removeEventListener("teledrive:encrypted-lock-toggle", h);
  }, []);
  return on;
}
