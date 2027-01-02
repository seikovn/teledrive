import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getPlatform, viewportDiagnostics } from "@/lib/platform";
import {
  IosAutoBackupSettings, loadIosSettings, saveIosSettings, setIosAutoBackupEnabled,
  fetchPostableChannels, smartCleanup, BackupProgress,
  subscribeBackupProgress, pauseIosAutoBackup, resumeIosAutoBackup,
  photoAuthStatus, openIosAppSettings, PhotoAuthStatus, connectionType, startIosAutoBackup,
  getUploadedIds, resetBackupCheckpoint, destinationTitle, STORAGE_DESTINATION_TITLE,
} from "@/lib/backup/iosAutoBackup";

export function useIosBackupProgress() {
  const [p, setP] = useState<BackupProgress | null>(null);
  useEffect(() => subscribeBackupProgress(setP), []);
  return getPlatform() === "ios" ? p : null;
}
const pct = (p: BackupProgress) => p.total ? Math.min(100, Math.floor(p.current/p.total*100)) : 0;
const active = (p: BackupProgress|null) => !!p && (p.running || p.paused || p.needsStart || p.waitingWifi || p.auth==="denied" || p.auth==="restricted");

export function IosBackupDetailSheet({p,open,onOpenChange}:{p:BackupProgress;open:boolean;onOpenChange:(v:boolean)=>void}) {
  const s=loadIosSettings();
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-w-sm rounded-3xl">
    <DialogHeader><DialogTitle>Chi tiết sao lưu iPhone</DialogTitle></DialogHeader>
    <div className="space-y-3 text-sm">
      <p className="tabular-nums"><b>{p.current}/{p.total}</b> file đã được Telegram xác nhận{p.total?` · ${pct(p)}%`:""}{p.failed?` · lỗi ${p.failed}`:""}</p>
      <div className="h-2 rounded bg-muted overflow-hidden"><div className="h-full bg-primary transition-all" style={{width:`${pct(p)}%`}}/></div>
      <p className="break-words [overflow-wrap:anywhere]">Đích: <b>{destinationTitle(s)}{s.targetType==="storage"?" · /iPhone Backup":""}</b></p>
      {p.currentFile && <p className="break-all [overflow-wrap:anywhere]">Đang tải: {p.currentFile}</p>}
      {p.lastMessageId ? <p className="break-all [overflow-wrap:anywhere]">File cuối đã xác nhận: {p.lastUploadedFile} → {p.lastDestination} · message #{p.lastMessageId}</p> : <p>Chưa có file nào được Telegram xác nhận trong phiên này.</p>}
      {p.auth==="limited" && <p>Quyền “Ảnh đã chọn”: chỉ sao lưu ảnh đã chọn. Muốn toàn bộ, chọn “Tất cả ảnh” trong Cài đặt iOS.</p>}
      {p.lastError && <p className="text-destructive break-all [overflow-wrap:anywhere]">Lỗi gần nhất: {p.lastError}</p>}
      <div className="flex gap-2">
        {p.paused ? <Button onClick={resumeIosAutoBackup}>Tiếp tục</Button> : p.running ? <Button variant="outline" onClick={pauseIosAutoBackup}>Tạm dừng</Button> : null}
        {(p.auth==="denied"||p.auth==="restricted") && <Button onClick={openIosAppSettings}>Mở Cài đặt iOS</Button>}
      </div>
    </div></DialogContent></Dialog>;
}

/** Consensus (Muse+Miso): healthy = thin row under Home header;
 *  error / not-started = large card. No floating banner, no tab-bar %. */
export function IosBackupStatusCard() {
  const p=useIosBackupProgress(); const [open,setOpen]=useState(false);
  if(!p) return null;
  const denied=p.auth==="denied"||p.auth==="restricted";
  const notStarted=p.needsStart&&!p.running;
  const attention=denied||notStarted||p.failed>0;
  if(!attention){
    const label=p.paused?`Đã tạm dừng sao lưu · ${p.current}/${p.total} · ${pct(p)}%`
      :p.waitingWifi&&!p.running?`Đang chờ Wi-Fi để sao lưu · ${p.current}/${p.total}`
      :p.running?`Đang sao lưu ${p.current}/${p.total} file đã xác nhận · ${pct(p)}%`
      :p.total?`Đã sao lưu ${p.current}/${p.total} file · TeleDrive Storage · /iPhone Backup`
      :"Sao lưu iPhone · TeleDrive Storage · /iPhone Backup";
    return <section aria-label="Trạng thái sao lưu iPhone" className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/40 px-3 py-1.5">
      <button type="button" onClick={()=>setOpen(true)} aria-label={`${label}. Chạm để xem chi tiết`}
        className="flex-1 min-w-0 min-h-11 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg">
        <span className="flex items-center gap-2 text-[13px] tabular-nums">
          <span aria-hidden="true" className={p.running?"text-[#0b57d0] font-bold":"text-muted-foreground"}>{p.running?"↑":p.paused?"⏸":"✓"}</span>
          <span className="truncate">{label}</span>
          <span className="text-xs text-primary shrink-0 ml-auto">Chi tiết ›</span>
        </span>
        {(p.running||p.paused)&&<span className="block h-1 rounded bg-background overflow-hidden mt-1"><span className="block h-full bg-[#0b57d0] transition-all" style={{width:`${pct(p)}%`}}/></span>}
      </button>
      {p.paused?<Button size="sm" variant="outline" className="min-h-11 shrink-0" onClick={resumeIosAutoBackup}>▶ Tiếp tục</Button>
        :p.running?<Button size="sm" variant="ghost" className="min-h-11 shrink-0" onClick={pauseIosAutoBackup}>⏸ Tạm dừng</Button>:null}
      <IosBackupDetailSheet p={p} open={open} onOpenChange={setOpen}/>
    </section>;
  }
  const title=denied?"Chưa có quyền ảnh — sao lưu chưa chạy":notStarted?"Sao lưu ảnh/video iPhone chưa bắt đầu":`Sao lưu có ${p.failed} file lỗi`;
  return <section aria-label="Trạng thái sao lưu iPhone" className="rounded-2xl border-2 border-destructive/50 bg-destructive/5 dark:bg-destructive/10 p-4 space-y-3">
    <button type="button" onClick={()=>setOpen(true)} className="w-full text-left min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">
      <span className="flex items-baseline justify-between gap-3"><b className="text-base">⚠️ {title}</b><span className="text-xs text-primary shrink-0">Chi tiết ›</span></span>
      <span className="block text-sm text-muted-foreground mt-1 tabular-nums">
        {denied?"Cho phép TeleDrive truy cập “Tất cả ảnh” để tự sao lưu toàn bộ thư viện, không chọn thủ công."
          :notStarted?"Nhấn Upload → cho phép truy cập ảnh → toàn bộ ảnh/video tự tải lên TeleDrive Storage · /iPhone Backup."
          :`${p.current}/${p.total} file đã được Telegram xác nhận · ${pct(p)}% · lỗi ${p.failed} file — chạm để xem tên file và lý do.`}
      </span>
      {p.lastError&&<span className="block text-xs text-destructive mt-1 break-all [overflow-wrap:anywhere]">Lỗi gần nhất: {p.lastError}</span>}
    </button>
    <div className="flex gap-2 flex-wrap">
      {notStarted&&<Button className="min-h-11" onClick={()=>void startIosAutoBackup()}>⬆ Upload — bắt đầu sao lưu</Button>}
      {denied&&<Button className="min-h-11" onClick={openIosAppSettings}>Mở Cài đặt iOS</Button>}
      {p.paused?<Button className="min-h-11" onClick={resumeIosAutoBackup}>▶ Tiếp tục</Button>
        :p.running?<Button variant="outline" className="min-h-11" onClick={pauseIosAutoBackup}>⏸ Tạm dừng</Button>:null}
    </div>
    <IosBackupDetailSheet p={p} open={open} onOpenChange={setOpen}/>
  </section>;
}

/** Compact in-flow Files header progress; never floats over content. */
export function IosBackupHeaderProgress() {
  const p=useIosBackupProgress(); const [open,setOpen]=useState(false);
  if(!active(p)||!p) return null;
  return <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/50 px-3 py-2 text-xs shrink-0">
    <button type="button" onClick={()=>setOpen(true)} className="flex-1 min-w-0 min-h-11 text-left cursor-pointer">
      <span className="block truncate tabular-nums">📷 {p.paused?"Đã tạm dừng":p.waitingWifi&&!p.running?"Chờ Wi-Fi":p.needsStart&&!p.running?"Chưa bắt đầu sao lưu":`Đang sao lưu ${p.current}/${p.total} · ${pct(p)}%`}{p.failed?` · lỗi ${p.failed}`:""}</span>
      {(p.running||p.paused)&&<span className="block h-1 rounded bg-background overflow-hidden mt-1"><span className="block h-full bg-primary" style={{width:`${pct(p)}%`}}/></span>}
    </button>
    {p.paused?<Button size="sm" className="min-h-11" onClick={resumeIosAutoBackup}>▶</Button>:p.running?<Button size="sm" variant="outline" className="min-h-11" onClick={pauseIosAutoBackup}>⏸</Button>:p.needsStart?<Button size="sm" className="min-h-11" onClick={()=>void startIosAutoBackup()}>Upload</Button>:null}
    <IosBackupDetailSheet p={p} open={open} onOpenChange={setOpen}/>
  </div>;
}

/** Deprecated floating banner: status now lives in Home card, Files header and tab badge. */
export function IosAutoBackupBanner() {
  return null;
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
