import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/** Prominent warning shown before enabling Encrypted lock. Explicit
 * acknowledgement checkbox required — forgotten password = permanent loss. */
export function EncryptedLockWarningDialog({ open, onClose, onConfirm }: {
  open: boolean; onClose: () => void; onConfirm: () => void;
}) {
  const [ack, setAck] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setAck(false); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>⚠️ Cảnh báo: Khoá mã hoá (Encrypted lock)</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 text-sm">
          <p className="font-medium text-red-600 dark:text-red-400">
            Quên mật khẩu = mất dữ liệu vĩnh viễn, không thể khôi phục.
          </p>
          <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
            <li>File được mã hoá thật (AES-GCM) bằng mật khẩu của riêng bạn trước khi lên Telegram.</li>
            <li>Không có nút “quên mật khẩu”, không reset, không khôi phục — kể cả nhà phát triển cũng không mở được.</li>
            <li>Hãy ghi mật khẩu ra nơi an toàn (trình quản lý mật khẩu / giấy cất kỹ) trước khi khoá.</li>
            <li>Thử trước với một bản sao/file không quan trọng: khoá rồi mở lại thành công mới khoá file thật.</li>
            <li>Khác với PIN lock (chỉ khoá trong app, file trên Telegram không đổi) — khoá mã hoá bảo vệ thật nhưng cũng không có đường lui.</li>
          </ul>
          <label className="flex items-start gap-2 pt-1 cursor-pointer">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="font-medium">Tôi hiểu, quên mật khẩu là mất dữ liệu vĩnh viễn</span>
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setAck(false); onClose(); }}>Huỷ</Button>
          <Button disabled={!ack}
            onClick={() => { setAck(false); onConfirm(); }}>
            Bật Encrypted lock
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
