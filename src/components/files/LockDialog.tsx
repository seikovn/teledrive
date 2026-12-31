import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { passwordStrength, TDLOCK_WARN_BYTES } from "@/lib/secure/tdlock";
import type { TeleFile } from "@/lib/types";
import { toast } from "sonner";

export type LockDialogMode = "lock" | "unlock-download" | "change-password" | "open-folder";
interface Props {
  file: TeleFile; mode: LockDialogMode; open: boolean; onClose: () => void;
  onSubmit: (password: string, newPassword?: string) => Promise<void>;
}
export function LockDialog({ file, mode, open, onClose, onSubmit }: Props) {
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [newPw, setNewPw] = useState(""); const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState(false);
  const strength = passwordStrength(mode === "change-password" ? newPw : pw);
  const needsConfirm = mode === "lock" || mode === "change-password";
  const confirmValue = mode === "change-password" ? newPw : pw;
  const mismatch = needsConfirm && pw2.length > 0 && pw2 !== confirmValue;
  const title = mode === "lock" ? "Lock with encryption"
    : mode === "change-password" ? "Change lock password"
    : mode === "open-folder" ? "Unlock folder" : "Unlock & download";
  const submit = async () => {
    if (mismatch) return;
    setBusy(true);
    try { await onSubmit(pw, mode === "change-password" ? newPw : undefined); onClose(); }
    catch (e: any) { toast.error(e?.message ?? "Failed — wrong password?"); }
    finally { setBusy(false); setPw(""); setPw2(""); setNewPw(""); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}: {file.name}</DialogTitle></DialogHeader>
        {mode === "lock" && (
          <div className="space-y-2 text-sm">
            <p className="font-medium text-red-600 dark:text-red-400">
              ⚠️ Quên mật khẩu = mất dữ liệu vĩnh viễn. Không reset, không khôi phục —
              kể cả nhà phát triển cũng không mở được.
            </p>
            <p className="text-muted-foreground">
              Ghi mật khẩu ra nơi an toàn trước khi khoá. Nên thử trước với một bản sao:
              khoá rồi mở lại thành công mới khoá file thật.
              {file.size > TDLOCK_WARN_BYTES && " File lớn: mã hoá trong bộ nhớ, có thể chậm."}
            </p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="font-medium">Tôi hiểu, quên mật khẩu là mất dữ liệu vĩnh viễn</span>
            </label>
          </div>)}
        <Input type="password" placeholder={mode === "change-password" ? "Current password" : "Password"}
          value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        {mode === "change-password" && (
          <Input type="password" placeholder="New password" value={newPw}
            onChange={(e) => setNewPw(e.target.value)} />)}
        {needsConfirm && (
          <>
            <Input type="password" placeholder="Confirm password" value={pw2}
              onChange={(e) => setPw2(e.target.value)} />
            {mismatch && <p className="text-xs text-red-600">Passwords do not match</p>}
            <div className="flex items-center gap-2 text-xs">
              <div className="h-1.5 flex-1 rounded bg-muted overflow-hidden">
                <div className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${(strength.score + 1) * 20}%` }} />
              </div><span>{strength.label}</span>
            </div>
          </>)}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !pw || mismatch || (needsConfirm && !pw2) ||
            (mode === "lock" && !ack) ||
            (mode === "change-password" && !newPw)} onClick={() => void submit()}>
            {busy ? "Working…" : title}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
