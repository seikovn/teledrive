import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pinRetryAfterMs, PIN_MIN_LENGTH } from "@/lib/secure/pinLock";
import type { TeleFile } from "@/lib/types";
import { toast } from "sonner";

export type PinLockDialogMode = "set" | "open" | "change" | "remove";
interface Props {
  file: TeleFile; mode: PinLockDialogMode; open: boolean; onClose: () => void;
  /** set: (pin) · open/remove: (pin) · change: (currentPin, newPin) */
  onSubmit: (pin: string, newPin?: string) => Promise<void>;
}
const TITLES: Record<PinLockDialogMode, string> = {
  set: "Lock with PIN", open: "Enter PIN", change: "Change PIN", remove: "Remove PIN lock",
};
export function PinLockDialog({ file, mode, open, onClose, onSubmit }: Props) {
  const [pin, setPin] = useState(""); const [pin2, setPin2] = useState("");
  const [newPin, setNewPin] = useState(""); const [busy, setBusy] = useState(false);
  const [waitMs, setWaitMs] = useState(() => pinRetryAfterMs(file.id));
  useEffect(() => {
    if (waitMs <= 0) return;
    const t = setInterval(() => setWaitMs(pinRetryAfterMs(file.id)), 500);
    return () => clearInterval(t);
  }, [waitMs, file.id]);
  const needsConfirm = mode === "set" || mode === "change";
  const confirmValue = mode === "change" ? newPin : pin;
  const mismatch = needsConfirm && pin2.length > 0 && pin2 !== confirmValue;
  const tooShort = needsConfirm && confirmValue.length > 0 && confirmValue.length < PIN_MIN_LENGTH;
  const submit = async () => {
    if (mismatch || tooShort || waitMs > 0) return;
    setBusy(true);
    try {
      await onSubmit(pin, mode === "change" ? newPin : undefined);
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Wrong PIN");
      setWaitMs(pinRetryAfterMs(file.id));
    } finally { setBusy(false); setPin(""); setPin2(""); setNewPin(""); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>🔐 {TITLES[mode]}: {file.name}</DialogTitle></DialogHeader>
        <p className="text-sm text-amber-600 dark:text-amber-400">
          PIN lock is app-level only: it stops someone opening this in TeleDrive,
          but the file on Telegram is unchanged and unencrypted — anyone signed
          into your Telegram can still open it. For real protection use
          “Lock with encryption” (AES-GCM).
        </p>
        <Input type="password" inputMode="numeric" autoComplete="off"
          placeholder={mode === "change" || mode === "remove" ? "Current PIN/password" : "PIN/password"}
          value={pin} onChange={(e) => setPin(e.target.value)} autoFocus
          onKeyDown={(e) => e.key === "Enter" && void submit()} />
        {mode === "change" && (
          <Input type="password" inputMode="numeric" autoComplete="off" placeholder="New PIN/password"
            value={newPin} onChange={(e) => setNewPin(e.target.value)} />)}
        {needsConfirm && (
          <>
            <Input type="password" inputMode="numeric" autoComplete="off" placeholder="Confirm PIN/password"
              value={pin2} onChange={(e) => setPin2(e.target.value)} />
            {mismatch && <p className="text-xs text-red-600">PINs do not match</p>}
            {tooShort && <p className="text-xs text-red-600">At least {PIN_MIN_LENGTH} characters</p>}
          </>)}
        {waitMs > 0 && (
          <p className="text-xs text-red-600">
            Too many wrong attempts — try again in {Math.ceil(waitMs / 1000)}s
          </p>)}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !pin || mismatch || tooShort || waitMs > 0 ||
            (needsConfirm && !pin2) || (mode === "change" && !newPin)}
            onClick={() => void submit()}>
            {busy ? "Working…" : TITLES[mode]}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
