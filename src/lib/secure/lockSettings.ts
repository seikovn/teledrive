/** Lock feature toggles. Both default OFF; neither ever auto-locks anything.
 * Turning off only hides lock-creation UI — already-locked items stay
 * unlockable with their password/PIN. */
import { useEffect, useState } from "react";

function makeToggle(key: string, event: string) {
  const isEnabled = (): boolean => {
    try { return localStorage.getItem(key) === "true"; } catch { return false; }
  };
  const setEnabled = (on: boolean): void => {
    try { localStorage.setItem(key, on ? "true" : "false"); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent(event, { detail: on }));
  };
  const useEnabled = (): boolean => {
    const [on, setOn] = useState(isEnabled);
    useEffect(() => {
      const h = () => setOn(isEnabled());
      window.addEventListener(event, h);
      return () => window.removeEventListener(event, h);
    }, []);
    return on;
  };
  return { isEnabled, setEnabled, useEnabled };
}

const encrypted = makeToggle("teledrive_encrypted_lock_enabled", "teledrive:encrypted-lock-toggle");
export const isEncryptedLockEnabled = encrypted.isEnabled;
export const setEncryptedLockEnabled = encrypted.setEnabled;
export const useEncryptedLockEnabled = encrypted.useEnabled;

const pin = makeToggle("teledrive_pin_lock_enabled", "teledrive:pin-lock-toggle");
export const isPinLockEnabled = pin.isEnabled;
export const setPinLockEnabled = pin.setEnabled;
export const usePinLockEnabled = pin.useEnabled;
