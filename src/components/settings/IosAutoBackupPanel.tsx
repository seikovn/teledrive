import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  IosAutoBackupSettings, loadIosSettings, saveIosSettings,
  fetchPostableChannels, runForegroundIosBackup, smartCleanup, BackupProgress,
} from "@/lib/backup/iosAutoBackup";

export default function IosAutoBackupPanel() {
  const [s, setS] = useState<IosAutoBackupSettings>(loadIosSettings());
  const [channels, setChannels] = useState<{ id: string; title: string }[]>([]);
  const [oled, setOled] = useState(false);
  const [progress, setProgress] = useState<BackupProgress>(
    { running: false, current: 0, total: 0, currentFile: "" });
  useEffect(() => { fetchPostableChannels().then(setChannels).catch(() => {}); }, []);
  const update = (patch: Partial<IosAutoBackupSettings>) => {
    const next = { ...s, ...patch }; setS(next); saveIosSettings(next);
  };
  if (oled) return (
    <div onClick={() => setOled(false)} style={{ position: "fixed", inset: 0,
      background: "#000", color: "#666", zIndex: 99999, display: "flex",
      flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <p>{progress.running
        ? `Đang sao lưu: ${progress.current}/${progress.total} (${progress.currentFile})`
        : "Đã sao lưu xong ảnh mới"}</p>
      <small>Chạm để thoát chế độ tiết kiệm pin</small>
    </div>);
  const row = "flex items-center gap-2 text-sm";
  return (
    <div className="p-4 rounded-2xl border border-border/70 space-y-3">
      <h3 className="font-semibold">iOS Auto Photo Backup</h3>
      <label className={row}><input type="checkbox" checked={s.enabled}
        onChange={(e) => update({ enabled: e.target.checked })} />
        Tự quét & tải ảnh lên mỗi khi mở app</label>
      <label className={row}>Đích:
        <select value={s.targetType === "saved" ? "saved" : s.targetChannelId}
          onChange={(e) => e.target.value === "saved"
            ? update({ targetType: "saved", targetChannelId: "", targetChannelTitle: "Saved Messages" })
            : update({ targetType: "channel", targetChannelId: e.target.value,
                targetChannelTitle: channels.find((c) => c.id === e.target.value)?.title || "" })}>
          <option value="saved">Saved Messages</option>
          {channels.map((c) => <option key={c.id} value={c.id}>Kênh: {c.title}</option>)}
        </select></label>
      <label className={row}><input type="checkbox" checked={s.includeVideos}
        onChange={(e) => update({ includeVideos: e.target.checked })} />
        Gồm video (tối đa {s.maxVideoSizeMB}MB)</label>
      <label className={row}><input type="checkbox" checked={s.wifiOnly}
        onChange={(e) => update({ wifiOnly: e.target.checked })} /> Chỉ khi Wi-Fi</label>
      <label className={row}><input type="checkbox" checked={s.autoHashtag}
        onChange={(e) => update({ autoHashtag: e.target.checked })} />
        Hashtag #YYYY_MM #iPhone #Backup</label>
      {progress.running && <p className="text-sm">
        Đang sao lưu {progress.current}/{progress.total}: {progress.currentFile}</p>}
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" onClick={() => runForegroundIosBackup(setProgress)}>Sao lưu ngay</Button>
        <Button size="sm" variant="outline" onClick={() => setOled(true)}>
          Treo máy đêm (màn hình đen OLED)</Button>
        {s.pendingDeleteIds.length > 0 && (
          <Button size="sm" variant="destructive" onClick={async () => {
            if (await smartCleanup()) setS(loadIosSettings());
          }}>Xóa {s.pendingDeleteIds.length} ảnh đã backup</Button>)}
      </div>
    </div>);
}
