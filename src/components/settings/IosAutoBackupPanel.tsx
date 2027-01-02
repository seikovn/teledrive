import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { getPlatform, viewportDiagnostics } from "@/lib/platform";
import {
  IosAutoBackupSettings, loadIosSettings, saveIosSettings, setIosAutoBackupEnabled,
  fetchPostableChannels, smartCleanup, BackupProgress,
  subscribeBackupProgress, pauseIosAutoBackup, resumeIosAutoBackup,
  photoAuthStatus, openIosAppSettings, PhotoAuthStatus, connectionType, startIosAutoBackup,
  getUploadedIds, resetBackupCheckpoint, destinationTitle, STORAGE_DESTINATION_TITLE,
} from "@/lib/backup/iosAutoBackup";

/** Global progress/permission banner — visible anywhere in the app. */
export function IosAutoBackupBanner() {
  const [p, setP] = useState<BackupProgress | null>(null);
  const [minimized, setMinimized] = useState(() =>
    typeof localStorage !== "undefined" &&
    localStorage.getItem("teledrive_backup_banner_minimized") === "1");
  const setMin = (v: boolean) => { setMinimized(v);
    try { localStorage.setItem("teledrive_backup_banner_minimized", v ? "1" : "0"); } catch {} };
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => subscribeBackupProgress(setP), []);
  // Publish the banner's real height so scroll content can pad its
  // bottom by exactly that much — otherwise the fixed banner covers
  // the last card/buttons on every screen (Home "Protect your
  // folders" peeking out from behind it).
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) { root.style.setProperty("--backup-banner-height", "0px"); return; }
    const apply = () => root.style.setProperty(
      "--backup-banner-height", `${el.offsetHeight + 24}px`);
    apply();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => { ro?.disconnect();
      root.style.setProperty("--backup-banner-height", "0px"); };
  });
  if (getPlatform() !== "ios" || !p) return null;
  const bar = "fixed left-3 right-3 bottom-[calc(var(--mobile-dock-clearance)+12px)] z-30 rounded-2xl border border-border bg-background/95 p-3 shadow-lg text-sm space-y-2";
  if (p.auth === "denied" || p.auth === "restricted") return (
    <div ref={ref} className={bar}>
      <p>📷 TeleDrive chưa được cấp quyền ảnh nên chưa tự sao lưu được.
        Vào Cài đặt iOS → TeleDrive → Ảnh → chọn “Tất cả ảnh”.</p>
      <Button size="sm" onClick={openIosAppSettings}>Mở Cài đặt iOS</Button>
    </div>);
  if (p.needsStart && !p.running) return (
    <div ref={ref} className={bar}>
      <p>📷 Sao lưu ảnh/video iPhone lên Telegram — toàn bộ thư viện, không chọn thủ công, đã tải rồi không tải lại.</p>
      <Button size="sm" className="w-full" onClick={() => void startIosAutoBackup()}>
        ⬆ Upload — bắt đầu sao lưu</Button>
    </div>);
  if (p.waitingWifi && !p.running) return (
    <div ref={ref} className={bar}><p>📷 Tự sao lưu ảnh đang chờ Wi-Fi (tắt “Chỉ khi Wi-Fi” trong Settings để chạy bằng 4G/5G).</p></div>);
  if (!p.running && !p.paused) return null;
  if (minimized) return (
    <div ref={ref} className="fixed right-3 bottom-[calc(var(--mobile-dock-clearance)+12px)] z-30 flex items-center gap-2 rounded-full border border-border bg-background/95 py-2 pl-3 pr-2 shadow-lg text-sm">
      <button type="button" aria-label="Mở rộng banner sao lưu"
        onClick={() => setMin(false)} className="tabular-nums">
        📷 {p.paused ? "⏸" : ""}{p.current}/{p.total}
        {p.total ? ` · ${Math.floor((p.current / p.total) * 100)}%` : ""} ▴
      </button>
      {p.paused
        ? <Button size="sm" variant="outline" className="h-7 rounded-full px-2"
            onClick={resumeIosAutoBackup}>▶</Button>
        : <Button size="sm" variant="outline" className="h-7 rounded-full px-2"
            onClick={pauseIosAutoBackup}>⏸</Button>}
    </div>);
  return (
    <div ref={ref} className={bar}>
      <button type="button" aria-label="Thu nhỏ banner sao lưu"
        onClick={() => setMin(true)}
        className="absolute right-2 top-2 rounded-full px-2 py-0.5 text-muted-foreground">
        ▾ Thu nhỏ</button>
      <p className="break-words [overflow-wrap:anywhere]">{p.paused ? "⏸ Đã tạm dừng sao lưu ảnh" :
        `📷 Đang tự sao lưu ảnh/video: ${p.current}/${p.total}`}
        {p.currentFile ? ` — ${p.currentFile}` : ""}
        {p.failed ? ` (lỗi ${p.failed})` : ""}</p>
      {p.auth === "limited" && <p>Bạn đang cấp quyền “Ảnh đã chọn” nên chỉ sao lưu các ảnh đã chọn.
        Muốn sao lưu toàn bộ: Cài đặt iOS → TeleDrive → Ảnh → “Tất cả ảnh”.</p>}
      <div className="h-2 rounded bg-muted overflow-hidden">
        <div className="h-full bg-primary transition-all"
          style={{ width: p.total ? `${Math.min(100, (p.current / p.total) * 100)}%` : "0%" }} />
      </div>
      {p.paused
        ? <Button size="sm" onClick={resumeIosAutoBackup}>Tiếp tục</Button>
        : <Button size="sm" variant="outline" onClick={pauseIosAutoBackup}>Tạm dừng</Button>}
    </div>);
}

export default function IosAutoBackupPanel() {
  const [s, setS] = useState<IosAutoBackupSettings>(loadIosSettings());
  const [channels, setChannels] = useState<{ id: string; title: string }[]>([]);
  const [oled, setOled] = useState(false);
  const [auth, setAuth] = useState<PhotoAuthStatus | null>(null);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [checkpointCount, setCheckpointCount] = useState(() => getUploadedIds().length);
  useEffect(() => { fetchPostableChannels().then(setChannels).catch(() => {}); }, []);
  useEffect(() => { photoAuthStatus(false).then(setAuth); }, []);
  useEffect(() => subscribeBackupProgress(setProgress), []);
  useEffect(() => { setCheckpointCount(getUploadedIds().length); }, [progress]);
  const update = (patch: Partial<IosAutoBackupSettings>) => {
    const next = { ...s, ...patch }; setS(next); saveIosSettings(next);
  };
  if (oled) return (
    <div onClick={() => setOled(false)} style={{ position: "fixed", inset: 0,
      background: "#000", color: "#666", zIndex: 99999, display: "flex",
      flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <p>{progress?.running
        ? `Đang sao lưu: ${progress.current}/${progress.total} (${progress.currentFile})`
        : "Đã sao lưu xong"}</p>
      <small>Chạm để thoát chế độ tiết kiệm pin</small>
    </div>);
  const row = "flex items-center gap-2 text-sm min-w-0 flex-wrap";
  return (
    <div className="p-4 rounded-2xl border border-border/70 space-y-3 max-w-full min-w-0 overflow-hidden">
      <h3 className="font-semibold">Tự động sao lưu ảnh/video iPhone</h3>
      <p className="text-sm text-muted-foreground">
        Bấm Upload → cho phép truy cập ảnh → toàn bộ ảnh/video tự tải lên,
        không cần chọn thủ công. Đã tải rồi thì không tải lại.
        Sau lần đầu, mở app là tự chạy tiếp.</p>
      {(auth === "denied" || auth === "restricted") && (
        <div className="text-sm space-y-2">
          <p>⚠️ Chưa có quyền ảnh. Vào Cài đặt iOS → TeleDrive → Ảnh → “Tất cả ảnh”.</p>
          <Button size="sm" onClick={openIosAppSettings}>Mở Cài đặt iOS</Button>
        </div>)}
      {auth === "limited" && <p className="text-sm">⚠️ Đang cấp quyền “Ảnh đã chọn”:
        chỉ các ảnh đã chọn được sao lưu. Chọn “Tất cả ảnh” trong Cài đặt iOS để sao lưu toàn bộ.</p>}
      <label className={row}><input type="checkbox" checked={s.enabled}
        onChange={(e) => { setIosAutoBackupEnabled(e.target.checked); setS(loadIosSettings()); }} />
        Tự động sao lưu khi mở app</label>
      <label className={row}>Đích:
        <select className="min-w-0 max-w-full flex-1 truncate"
          value={s.targetType === "channel" ? s.targetChannelId : s.targetType}
          onChange={(e) => e.target.value === "storage"
            ? update({ targetType: "storage", targetChannelId: "",
                targetChannelTitle: STORAGE_DESTINATION_TITLE, destinationChosen: true })
            : e.target.value === "saved"
            ? update({ targetType: "saved", targetChannelId: "",
                targetChannelTitle: "Saved Messages", destinationChosen: true })
            : update({ targetType: "channel", targetChannelId: e.target.value, destinationChosen: true,
                targetChannelTitle: channels.find((c) => c.id === e.target.value)?.title || "" })}>
          <option value="storage">{STORAGE_DESTINATION_TITLE} (kênh lưu trữ của app — thấy trong Files/Gallery)</option>
          <option value="saved">Saved Messages</option>
          {channels.filter((c) => c.title !== STORAGE_DESTINATION_TITLE)
            .map((c) => <option key={c.id} value={c.id}>Kênh: {c.title}</option>)}
        </select></label>
      <p className="text-xs text-muted-foreground">Ảnh/video sao lưu sẽ vào: <b>{destinationTitle(s)}</b></p>
      <label className={row}><input type="checkbox" checked={s.includeVideos}
        onChange={(e) => update({ includeVideos: e.target.checked })} />
        Gồm video (tối đa {s.maxVideoSizeMB}MB)</label>
      <label className={row}><input type="checkbox" checked={s.wifiOnly}
        onChange={(e) => update({ wifiOnly: e.target.checked })} /> Chỉ khi Wi-Fi</label>
      <label className={row}><input type="checkbox" checked={s.autoHashtag}
        onChange={(e) => update({ autoHashtag: e.target.checked })} />
        Hashtag #YYYY_MM #iPhone #Backup</label>
      {progress?.running && <p className="text-sm break-all [overflow-wrap:anywhere]">
        Đang sao lưu {progress.current}/{progress.total}: {progress.currentFile}</p>}
      <div className="text-xs text-muted-foreground space-y-1 border-t pt-2 break-all [overflow-wrap:anywhere]">
        <p>Chẩn đoán: nền tảng={getPlatform()} · quyền ảnh={auth ?? progress?.auth ?? "chưa kiểm tra"}
          · bật={String(s.enabled)} · đang chạy={String(!!progress?.running)}
          · tiến độ={progress?.current ?? 0}/{progress?.total ?? 0} · lỗi={progress?.failed ?? 0}
          · chờ Wi-Fi={String(!!progress?.waitingWifi)} (kết nối={connectionType()})
          · Telegram={progress?.telegramStatus || (progress?.telegramConnected == null ? "chưa kiểm tra" : String(progress.telegramConnected))}
          · quét={progress?.scanStatus || "chưa quét"}/{progress?.scanTotal ?? 0} · đã bắt đầu={String(!!s.userStarted)}</p>
        <p>Đích sao lưu: {destinationTitle(s)}{s.targetType === "storage" ? " · thư mục /iPhone Backup" : ""}</p>
        <p>File cuối đã xác nhận trên Telegram: {progress?.lastMessageId
          ? `${progress.lastUploadedFile} → ${progress.lastDestination} · message #${progress.lastMessageId}`
          : "chưa có file nào được Telegram xác nhận trong phiên này"}</p>
        <p>Viewport: {viewportDiagnostics()}</p>
        {progress?.lastError && <p className="text-destructive">Lỗi gần nhất: {progress.lastError}</p>}
        {progress?.lastAttemptAt ? <p>Lần thử gần nhất: {new Date(progress.lastAttemptAt).toLocaleTimeString()}</p> : null}
      </div>
      <div className="flex gap-2 flex-wrap">
        <Button size="sm" onClick={async () => {
          await startIosAutoBackup(); setS(loadIosSettings());
          setAuth(await photoAuthStatus(false));
        }}>{s.userStarted ? "Sao lưu ngay" : "⬆ Upload — bắt đầu sao lưu"}</Button>
        {progress?.running && !progress.paused &&
          <Button size="sm" variant="outline" onClick={pauseIosAutoBackup}>Tạm dừng</Button>}
        {progress?.paused &&
          <Button size="sm" variant="outline" onClick={resumeIosAutoBackup}>Tiếp tục</Button>}
        <Button size="sm" variant="outline" onClick={() => setOled(true)}>
          Treo máy đêm (màn hình đen OLED)</Button>
        {s.pendingDeleteIds.length > 0 && (
          <Button size="sm" variant="destructive" onClick={async () => {
            if (await smartCleanup()) setS(loadIosSettings());
          }}>Xóa {s.pendingDeleteIds.length} ảnh đã backup</Button>)}
        <Button size="sm" variant="outline" disabled={!!progress?.running}
          onClick={() => setConfirmReset(true)}>
          Đặt lại checkpoint sao lưu{checkpointCount ? ` (${checkpointCount} file)` : ""}</Button>
      </div>
      {progress?.running && <p className="text-xs text-muted-foreground">
        Muốn đặt lại checkpoint: tạm dừng sao lưu trước.</p>}
      {confirmReset && (
        <div className="text-sm space-y-2 rounded-xl border border-destructive/50 p-3">
          <p>⚠️ Đặt lại checkpoint sẽ quên {checkpointCount} file đã đánh dấu
            “đã sao lưu” trên máy này. Lần sao lưu sau app quét lại toàn bộ
            thư viện từ đầu.</p>
          <p>Nếu các file đó thật ra đã lên Telegram rồi, quét lại sẽ
            tải lên lần nữa và tạo file trùng trên Telegram.</p>
          <p>Chỉ xóa checkpoint trên máy — không xóa ảnh trong iPhone,
            không xóa file nào trên Telegram, cài đặt giữ nguyên.</p>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="destructive" onClick={() => {
              resetBackupCheckpoint();
              setCheckpointCount(0); setS(loadIosSettings()); setConfirmReset(false);
            }}>Đặt lại checkpoint</Button>
            <Button size="sm" variant="outline" onClick={() => setConfirmReset(false)}>
              Hủy</Button>
          </div>
        </div>)}
    </div>);
}
