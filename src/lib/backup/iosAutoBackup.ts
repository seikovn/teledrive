import { invoke } from "@tauri-apps/api/core";
import { getClient } from "../telegram/client";
import { getMtprotoBackendMode, uploadFileNative } from "../telegram/nativeBackend";
import { getActiveNativeContext, resolveNativeChannelRef, rpcListChannels } from "../telegram/rpcClient";
import { useAuthStore } from "../../stores/authStore";
import { useFileStore } from "../../stores/fileStore";
import { getPlatform } from "../platform";
import { getStorageChannelId, matchesStorageChannelTitle } from "../telegram/channelManager";
import { buildUploadCaption } from "../storage/channelFileParser";

export interface IosAutoBackupSettings {
  enabled: boolean; userOptedOut?: boolean; userStarted?: boolean; targetType: "storage" | "saved" | "channel"; destinationChosen?: boolean; destinationV2?: boolean;
  targetChannelId: string; targetChannelTitle: string;
  includeVideos: boolean; maxVideoSizeMB: number; wifiOnly: boolean;
  safeModeDelayMs: number; autoHashtag: boolean; pendingDeleteIds: string[];
}
// Flow (user-corrected): Step 1 tap Upload -> Step 2 iOS photo permission
// prompt -> Step 3 upload progress. First use never auto-prompts/uploads
// on app open; after the user starts once (userStarted), later opens
// auto-resume. Settings toggle off stops everything.
export const STORAGE_DESTINATION_TITLE = "TeleDrive Storage";
export const defaultIosSettings: IosAutoBackupSettings = {
  enabled: true, targetType: "storage", targetChannelId: "",
  targetChannelTitle: STORAGE_DESTINATION_TITLE, destinationV2: true, includeVideos: true,
  maxVideoSizeMB: 100, wifiOnly: true, safeModeDelayMs: 1500,
  autoHashtag: true, pendingDeleteIds: [],
};
const SKEY = "teledrive_ios_autobackup_settings";
const UKEY = "teledrive_ios_uploaded_asset_ids";
const store = () => (typeof localStorage !== "undefined" ? localStorage : null);

export function loadIosSettings(): IosAutoBackupSettings {
  try {
    const r = store()?.getItem(SKEY);
    if (!r) return { ...defaultIosSettings };
    const parsed = JSON.parse(r);
    const merged = { ...defaultIosSettings, ...parsed };
    // Migration: builds before default-on stored enabled:false/includeVideos:false
    // as defaults, not as a user choice. Unless the user explicitly opted out
    // (userOptedOut), turn auto-backup (incl. videos) back on.
    if (!parsed.userOptedOut) { merged.enabled = true; merged.includeVideos = true; }
    // Destination migration: Saved Messages was the old default, never an
    // explicit choice (no destinationChosen flag) -> move to the
    // TeleDrive Storage channel, same place manual uploads land and
    // visible in the app. Explicit Saved Messages choice is respected.
    // Destination v2 (build 30): on device, backup still landed in the
    // wrong place — the old destinationChosen flag could be set merely
    // by touching the picker in earlier builds, so it cannot prove an
    // explicit choice. One-time force to TeleDrive Storage /iPhone
    // Backup; only choices made after this migration are respected.
    if (!parsed.destinationV2) {
      merged.targetType = "storage"; merged.targetChannelId = "";
      merged.targetChannelTitle = STORAGE_DESTINATION_TITLE;
      merged.destinationChosen = false; merged.destinationV2 = true;
      saveIosSettings(merged);
    } else if (parsed.targetType === "saved" && !parsed.destinationChosen) {
      merged.targetType = "storage"; merged.targetChannelId = "";
      merged.targetChannelTitle = STORAGE_DESTINATION_TITLE;
    }
    return merged;
  } catch { return { ...defaultIosSettings }; }
}
export function saveIosSettings(s: IosAutoBackupSettings) { store()?.setItem(SKEY, JSON.stringify(s)); }
export function setIosAutoBackupEnabled(enabled: boolean) {
  const s = loadIosSettings();
  s.enabled = enabled; s.userOptedOut = !enabled; saveIosSettings(s);
  if (!enabled) { pauseIosAutoBackup(); emit({ enabled: false, needsStart: false }); }
  else if (s.userStarted) void ensureIosAutoBackup();
  else emit({ enabled: true, needsStart: true }); // wait for Upload tap
}
/** Pure gate: what an app-open (non-user-initiated) attempt may do. */
export function backupGate(s: IosAutoBackupSettings, uploadedCount: number,
  auth: PhotoAuthStatus | null, userInitiated: boolean):
  "disabled" | "needs-start" | "run" {
  if (!s.enabled) return "disabled";
  if (userInitiated || s.userStarted) return "run";
  // Existing users from before this flow: already authorized and already
  // uploading -> they have effectively started; keep auto-resuming.
  if ((auth === "authorized" || auth === "limited") && uploadedCount > 0) return "run";
  return "needs-start";
}
export function getUploadedIds(): string[] {
  try { return JSON.parse(store()?.getItem(UKEY) || "[]"); } catch { return []; }
}
/** Forget which assets were marked backed up, so the next run rescans
 *  the whole library. Clears ONLY the checkpoint (uploaded ids + the
 *  pending-delete list derived from it, which must not outlive it or
 *  Smart Cleanup could delete photos that were never confirmed on
 *  Telegram). Settings, photos and Telegram files are untouched.
 *  If files really did land in Saved Messages, rescanning re-uploads
 *  them and creates duplicates — the UI must warn before calling. */
export function resetBackupCheckpoint(): number {
  const cleared = getUploadedIds().length;
  store()?.removeItem(UKEY);
  const s = loadIosSettings();
  if (s.pendingDeleteIds.length) { s.pendingDeleteIds = []; saveIosSettings(s); }
  emit({ current: 0, total: 0, done: false, failed: 0, currentFile: "",
    lastUploadedFile: "", lastMessageId: 0, lastDestination: "",
    scanStatus: "", scanTotal: 0, lastError: "" });
  return cleared;
}
export function markUploaded(id: string) {
  const set = new Set(getUploadedIds()); set.add(id);
  store()?.setItem(UKEY, JSON.stringify([...set]));
  const s = loadIosSettings();
  if (!s.pendingDeleteIds.includes(id)) { s.pendingDeleteIds.push(id); saveIosSettings(s); }
}
export function buildCaption(fileName: string, creationDate: number, hashtag: boolean): string {
  if (!hashtag) return fileName;
  const d = new Date(creationDate);
  return `#${d.getFullYear()}_${String(d.getMonth() + 1).padStart(2, "0")} #iPhone #Backup\n${fileName}`;
}
export function connectionType(): string {
  return String((navigator as any)?.connection?.type ?? "unknown");
}
/** WKWebView/VPN report connection.type unreliably (often undefined or
 *  "cellular" on Wi-Fi+VPN). Only an explicit cellular report blocks;
 *  unknown is treated as Wi-Fi so backup is not silently stalled. */
export function isWifi(type: string = connectionType()): boolean {
  return type !== "cellular";
}
export async function fetchPostableChannels(deps: any = {}) {
  const phone = useAuthStore.getState().phoneNumber;
  const storageId = await (deps.getStorageId ?? getStorageChannelId)(phone).catch(() => undefined);
  let list: { id: string; title: string }[] = [];
  if ((deps.mode ?? getMtprotoBackendMode()) === "rust") {
    const chans = await (deps.listChannels ?? rpcListChannels)();
    list = chans.filter((d: any) => d.canPost || matchesStorageChannelTitle(d.title)
        || (storageId && String(d.channelId) === String(storageId)))
      .map((d: any) => ({ id: d.channelId,
        title: matchesStorageChannelTitle(d.title) ? STORAGE_DESTINATION_TITLE : (d.title || "Channel") }));
  } else {
    const client: any = (deps.getClient ?? getClient)();
    const dialogs = await client.getDialogs({ limit: 100 });
    list = dialogs.filter((d: any) => d.isChannel &&
      (d.entity?.creator || d.entity?.adminRights?.postMessages
        || matchesStorageChannelTitle(d.title)))
      .map((d: any) => ({ id: String(d.id ?? ""),
        title: matchesStorageChannelTitle(d.title) ? STORAGE_DESTINATION_TITLE : (d.title || "Channel") }));
  }
  // Pin TeleDrive Storage first with its real name even if the dialog
  // list missed it (canPost false / not in first page): its id is in
  // the vault from first login, which is where manual uploads go.
  const rest = list.filter((c) => c.title !== STORAGE_DESTINATION_TITLE
    && !(storageId && String(c.id) === String(storageId)));
  const found = list.find((c) => c.title === STORAGE_DESTINATION_TITLE
    || (storageId && String(c.id) === String(storageId)));
  const storage = found ?? (storageId ? { id: String(storageId), title: STORAGE_DESTINATION_TITLE } : null);
  return storage ? [{ ...storage, title: STORAGE_DESTINATION_TITLE }, ...rest] : rest;
}
/** Caption for the storage channel: #td marker first (so the app indexes
 *  the file and it shows in Files/Gallery), hashtag+name after. */
export function storageBackupCaption(fileName: string, creationDate: number, hashtag: boolean): string {
  const marker = buildUploadCaption({ folderPath: "/iPhone Backup", fileName, seg: 0, totalSegs: 1 });
  return `${marker}\n${buildCaption(fileName, creationDate, hashtag)}`;
}
export function destinationTitle(s: IosAutoBackupSettings): string {
  if (s.targetType === "storage") return STORAGE_DESTINATION_TITLE;
  if (s.targetType === "saved") return "Saved Messages";
  return s.targetChannelTitle || "channel";
}
export type PhotoAuthStatus = "notDetermined" | "authorized" | "limited" |
  "denied" | "restricted" | "unsupported";
export async function photoAuthStatus(request = false): Promise<PhotoAuthStatus> {
  if (getPlatform() !== "ios") { emit({ lastError: `platform=${getPlatform()}` }); return "unsupported"; }
  try {
    const st = await invoke<PhotoAuthStatus>("ios_photo_authorization", { request });
    emit({ auth: st, lastError: "" });
    return st;
  } catch (e: any) {
    // Never swallow: a missing command/ACL/plist failure must be visible.
    emit({ auth: "unsupported", lastError: `ios_photo_authorization: ${e?.message ?? e}` });
    return "unsupported";
  }
}
export function openIosAppSettings() {
  void invoke("ios_open_app_settings").catch(() => {});
}

export interface BackupProgress {
  running: boolean; paused: boolean; current: number; total: number;
  currentFile: string; failed: number;
  auth: PhotoAuthStatus | null; waitingWifi: boolean; done: boolean;
  lastError: string; lastAttemptAt: number; enabled: boolean;
  telegramConnected: boolean | null; telegramStatus: string;
  scanStatus: string; scanTotal: number; needsStart: boolean;
  // Last CONFIRMED upload (Telegram returned a message id). If progress
  // moves but this stays empty, uploads are not landing — see runLoop.
  lastUploadedFile: string; lastMessageId: number; lastDestination: string;
}
const idle: BackupProgress = { running: false, paused: false, current: 0, total: 0,
  currentFile: "", failed: 0, auth: null, waitingWifi: false, done: false,
  lastError: "", lastAttemptAt: 0, enabled: true,
  telegramConnected: null, telegramStatus: "", scanStatus: "", scanTotal: 0, needsStart: false,
  lastUploadedFile: "", lastMessageId: 0, lastDestination: "" };
let progress: BackupProgress = { ...idle };
const listeners = new Set<(p: BackupProgress) => void>();
function emit(patch: Partial<BackupProgress>) {
  progress = { ...progress, ...patch };
  listeners.forEach((fn) => fn(progress));
}
export function getBackupProgress() { return progress; }
export function subscribeBackupProgress(fn: (p: BackupProgress) => void) {
  listeners.add(fn); fn(progress);
  return () => { listeners.delete(fn); };
}
let running = false;
let pauseRequested = false;
export function pauseIosAutoBackup() {
  pauseRequested = true;
  if (running) emit({ paused: true });
}
export function resumeIosAutoBackup() {
  pauseRequested = false;
  emit({ paused: false });
  void startIosAutoBackup(); // user tap = consent to start/resume
}
/** Step 1 (Upload tap): persist consent, then Step 2 permission prompt
 *  and Step 3 progress happen inside ensureIosAutoBackup. */
export async function startIosAutoBackup(): Promise<number> {
  const s = loadIosSettings();
  s.userStarted = true; s.enabled = true; s.userOptedOut = false;
  saveIosSettings(s);
  emit({ enabled: true, needsStart: false });
  return ensureIosAutoBackup(true);
}

const BATCH = 30;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function floodWaitSeconds(err: any): number {
  const m = String(err?.message ?? err ?? "").match(/FLOOD_WAIT_?(\d+)|wait of (\d+) seconds/i);
  return m ? Number(m[1] ?? m[2]) : 0;
}

/** App-open entry: auto-resumes only after the user started once.
 *  userInitiated=true is the Upload tap (Step 1) -> permission (Step 2)
 *  -> progress (Step 3). */
export async function ensureIosAutoBackup(userInitiated = false): Promise<number> {
  emit({ lastAttemptAt: Date.now() });
  if (getPlatform() !== "ios" || running) return 0;
  const s = loadIosSettings();
  emit({ enabled: s.enabled });
  if (!s.enabled) { emit({ needsStart: false, lastError: "disabled in settings" }); return 0; }
  if (!userInitiated && !s.userStarted) {
    const known = await photoAuthStatus(false); // never prompts
    if (backupGate(s, getUploadedIds().length, known, false) === "needs-start") {
      emit({ needsStart: true, auth: known });
      return 0;
    }
    s.userStarted = true; saveIosSettings(s); // pre-flow user, migrate
  }
  emit({ needsStart: false });
  const auth = await photoAuthStatus(true); // Step 2: iOS prompt if needed
  emit({ auth });
  if (auth !== "authorized" && auth !== "limited") return 0;
  try { return await runForegroundIosBackup(); }
  catch (e: any) { emit({ lastError: `backup: ${e?.message ?? e}` }); return 0; }
}

export async function runForegroundIosBackup(
  onProgress: (p: BackupProgress) => void = () => {}): Promise<number> {
  const unsub = subscribeBackupProgress(onProgress);
  try { return await runLoop(); } finally { unsub(); }
}

/** GramJS `client.connected` can read false while manual uploads work
 *  (flag/instance mismatch in WKWebView). It must never gate backup:
 *  try connect() with a timeout, report the attempt, proceed to scan
 *  regardless — real sendFile errors surface per file. */
/** Wait briefly for the Telegram client to finish initializing (session
 *  restore races app-open backup). Bounded: after timeout we proceed
 *  anyway — this must not become a gate again. */
export async function waitForClient(
  getter: () => any = getClient, timeoutMs = 15000, stepMs = 500): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try { return getter(); } catch (e) {
      if (Date.now() >= deadline) throw e;
      await sleep(stepMs);
    }
  }
}

/** Read a scanner temp file via native command. plugin-fs readFile is
 *  blocked by capability scope on the iOS container tmp path. */
export async function readTempFileBytes(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const raw: any = await invoke("ios_read_temp_file", { path });
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    const out = new Uint8Array(new ArrayBuffer(raw.byteLength));
    out.set(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
    return out;
  }
  if (Array.isArray(raw)) return Uint8Array.from(raw);
  throw new Error("ios_read_temp_file: unexpected response");
}

export async function attemptTelegramConnect(
  client: any, timeoutMs = 8000): Promise<string> {
  if (!client) return "no client";
  if (client.connected) return "connected (flag)";
  if (typeof client.connect !== "function") return "no connect() — proceeding";
  try {
    await Promise.race([client.connect(),
      sleep(timeoutMs).then(() => { throw new Error(`connect timeout ${timeoutMs}ms`); })]);
    return client.connected ? "connected after connect()"
      : "connect() resolved, flag still false — proceeding";
  } catch (e: any) {
    return `connect failed: ${e?.message ?? e} — proceeding to scan`;
  }
}

export function mimeFromName(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    heic: "image/heic", heif: "image/heif", gif: "image/gif",
    webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime",
    m4v: "video/x-m4v" } as Record<string, string>)[ext] ?? "application/octet-stream";
}
export class ClientUnavailableError extends Error {}
export interface ConfirmedUpload { messageId: number; destination: string }
type BackupSender = { label: string; destination: string; storageChannelId?: string;
  captionFor?: (it: any, caption: string) => string;
  send: (it: any, caption: string) => Promise<ConfirmedUpload> };

/** Realtime visibility: a confirmed backup file must appear in
 *  Files/Gallery/Home immediately, not after a restart orphan scan.
 *  Backup uploads bypass uploadManager, so insert through the same
 *  serialized store commit manual uploads use (dedupe by messageId,
 *  reconstructs the /iPhone Backup folder, debounced index save).
 *  Id matches the orphan-scan form so a later scan never duplicates. */
export async function insertBackedUpFileRealtime(
  channelId: string, it: any, messageId: number, deps: any = {},
): Promise<void> {
  const commit = deps.commit ?? (await import("../upload/uploadManager")).commitUploadedFileToStore;
  await commit(channelId, {
    id: `recovered_${messageId}`,
    name: it.fileName,
    size: Number(it.fileSize) || 0,
    mime: mimeFromName(it.fileName),
    folderPath: "/iPhone Backup",
    messageId,
    channelId,
    uploadedAt: Date.now(),
    starred: false, trashed: false, archived: false,
  });
}
/** A backup counts ONLY when Telegram confirms with a message id.
 *  Anything else (empty segments, id 0/missing) is an error: the asset
 *  must not be checkpointed, or it would be skipped forever while the
 *  progress counter claims it was backed up. */
export function confirmNativeUpload(res: any, destination: string): ConfirmedUpload {
  const segs = Array.isArray(res?.segments) ? res.segments : [];
  const ids = segs.map((s: any) => Number(s?.messageId ?? s?.message_id ?? 0));
  if (!segs.length || ids.some((id: number) => !Number.isFinite(id) || id <= 0))
    throw new Error(`upload chưa được Telegram xác nhận (segments=${segs.length}, messageIds=${ids.join(",") || "none"}) — không đánh dấu đã sao lưu`);
  return { messageId: ids[ids.length - 1], destination };
}
/** Resolve the SAME Telegram session the app itself uses. Pure-Rust boot
 *  (default on iOS) never initializes GramJS — restoreSession only sets
 *  native credentials — so getClient() always throws there and manual
 *  uploads go through uploadFileNative. Auto-backup must do the same.
 *  Throws ClientUnavailableError before any scan if no session is ready. */
export async function resolveBackupSender(s: IosAutoBackupSettings,
  deps: any = {}): Promise<BackupSender> {
  const mode = deps.mode ?? getMtprotoBackendMode();
  if (mode === "rust") {
    const getCtx = deps.getNativeContext ?? getActiveNativeContext;
    let creds = await getCtx();
    const deadline = Date.now() + (deps.waitMs ?? 15000);
    while (!creds && Date.now() < deadline) { await sleep(500); creds = await getCtx(); }
    if (!creds) throw new ClientUnavailableError(
      "Telegram chưa sẵn sàng (chưa đăng nhập hoặc phiên chưa khôi phục) — sao lưu chưa bắt đầu");
    let targetId = s.targetType === "channel" ? s.targetChannelId : "";
    if (s.targetType === "storage") {
      targetId = await (deps.getStorageId ?? getStorageChannelId)(
        useAuthStore.getState().phoneNumber).catch(() => undefined) ?? "";
      if (!targetId) throw new ClientUnavailableError(
        "Chưa tìm thấy kênh TeleDrive Storage — mở app đăng nhập xong rồi thử lại, hoặc chọn Saved Messages trong Settings");
    }
    const channel = targetId
      ? await (deps.resolveRef ?? resolveNativeChannelRef)(creds, targetId)
      : { channelId: 0, accessHash: 0 }; // 0 = Saved Messages (InputPeerSelf)
    const upload = deps.uploadNative ?? uploadFileNative;
    const destination = channel.channelId === 0 ? "Saved Messages" : destinationTitle(s);
    return { label: "native Rust session (same as manual upload)", destination,
      storageChannelId: s.targetType === "storage" ? targetId : undefined,
      captionFor: s.targetType === "storage"
        ? (it) => storageBackupCaption(it.fileName, it.creationDate, s.autoHashtag) : undefined,
      send: async (it, caption) => confirmNativeUpload(await upload(creds, {
        transferId: `ios-backup-${it.localIdentifier}`,
        channel, folderPath: s.targetType === "storage" ? "/iPhone Backup" : "/", filePath: it.filePath,
        fileName: it.fileName, mimeType: mimeFromName(it.fileName),
        caption, isPremium: Boolean(useAuthStore.getState().isPremium),
        concurrency: 2, maxFloodWaitSeconds: 300 }), destination) };
  }
  let client: any;
  try { client = await waitForClient(deps.getClient ?? getClient, deps.waitMs ?? 15000); }
  catch (e: any) { throw new ClientUnavailableError(
    `Telegram chưa sẵn sàng: ${e?.message ?? e}`); }
  const status = await attemptTelegramConnect(client);
  let peer: any = "me";
  let targetId = s.targetType === "channel" ? s.targetChannelId : "";
  if (s.targetType === "storage") {
    targetId = await (deps.getStorageId ?? getStorageChannelId)(
      useAuthStore.getState().phoneNumber).catch(() => undefined) ?? "";
    if (!targetId) throw new ClientUnavailableError(
      "Chưa tìm thấy kênh TeleDrive Storage — chọn Saved Messages trong Settings hoặc đăng nhập lại");
  }
  if (targetId) peer = await client.getEntity(targetId);
  const destination = peer === "me" ? "Saved Messages" : destinationTitle(s);
  return { label: `GramJS ${status}`, destination,
    storageChannelId: s.targetType === "storage" ? targetId : undefined,
    captionFor: s.targetType === "storage"
      ? (it) => storageBackupCaption(it.fileName, it.creationDate, s.autoHashtag) : undefined,
    send: async (it, caption) => {
    const bytes = await readTempFileBytes(it.filePath);
    const msg: any = await client.sendFile(peer, { file: new File([bytes], it.fileName),
      forceDocument: true, workers: 2, caption });
    const id = Number(msg?.id ?? 0);
    if (!Number.isFinite(id) || id <= 0)
      throw new Error("upload chưa được Telegram xác nhận (không có message id) — không đánh dấu đã sao lưu");
    return { messageId: id, destination }; } };
}

async function runLoop(): Promise<number> {
  const s = loadIosSettings();
  if (!s.enabled || running || getPlatform() !== "ios") return 0;
  if (s.wifiOnly && !isWifi()) {
    emit({ waitingWifi: true, lastError: `waiting Wi-Fi (connection=${connectionType()})` });
    return 0;
  }
  emit({ waitingWifi: false });
  running = true; pauseRequested = false;
  let sender: BackupSender;
  try { sender = await resolveBackupSender(s); }
  catch (e: any) { // no session: stop BEFORE scanning, never 30 futile fails
    running = false;
    emit({ telegramConnected: false, telegramStatus: String(e?.message ?? e),
      lastError: String(e?.message ?? e) });
    return 0;
  }
  emit({ telegramConnected: true, telegramStatus: `${sender.label} → ${sender.destination}`, lastDestination: sender.destination });
  let doneCount = 0; let failed = 0; let grandTotal = 0;
  // Progress is CUMULATIVE (checkpoint size), not per-session: showing
  // session count made 870 -> 44 look like checkpoint loss on reopen.
  const cumulative = () => getUploadedIds().length;
  // Duplicate guard: if checkpoint was lost (reinstall/new container)
  // but files already exist in /iPhone Backup, skip re-upload by
  // name+size match and re-seed the checkpoint instead.
  const existing = new Set(useFileStore.getState().files
    .filter((f:any)=>f.folderPath==="/iPhone Backup" && !f.trashed)
    .map((f:any)=>`${f.name}|${Number(f.size)||0}`));
  emit({ running: true, paused: false, waitingWifi: false, done: false, failed: 0 });
  try {
    await invoke("ios_set_keep_screen_on", { enabled: true }).catch(() => {});
    // Loop batches until the library is fully checkpointed (thousands OK).
    for (;;) {
      if (pauseRequested) { emit({ paused: true }); break; }
      let res: any;
      try {
        res = await invoke("ios_scan_new_media", {
          uploadedIds: getUploadedIds(), includeVideos: s.includeVideos,
          maxVideoSizeMb: s.maxVideoSizeMB, limit: BATCH });
      } catch (e: any) {
        emit({ scanStatus: "error", lastError: `scan: ${e?.message ?? e}` });
        return doneCount;
      }
      const items: any[] = res?.items ?? [];
      if (res?.status) emit({ auth: res.status });
      if (!grandTotal) grandTotal = res?.total ?? items.length;
      emit({ total: grandTotal, current: cumulative(),
        scanStatus: String(res?.status ?? "unknown"), scanTotal: res?.total ?? 0 });
      if (!items.length) {
        emit({ done: true, lastError: grandTotal > 0
          ? `scan returned 0 items but total=${grandTotal}` : "" });
        break;
      }
      let progressed = false;
      for (const it of items) {
        if (pauseRequested) break;
        emit({ current: cumulative(), total: grandTotal, currentFile: it.fileName });
        if (existing.has(`${it.fileName}|${Number(it.fileSize)||0}`)) {
          markUploaded(it.localIdentifier); progressed = true;
          emit({ current: cumulative(), total: grandTotal,
            telegramStatus: `đã có trên Telegram, bỏ qua trùng: ${it.fileName}` });
          await invoke("ios_cleanup_temp_file", { path: it.filePath }).catch(() => {});
          continue;
        }
        try {
          let confirmed: ConfirmedUpload;
          for (;;) {
            try {
              const baseCaption = buildCaption(it.fileName, it.creationDate, s.autoHashtag);
              confirmed = await sender.send(it,
                sender.captionFor ? sender.captionFor(it, baseCaption) : baseCaption);
              break;
            } catch (err) {
              const wait = floodWaitSeconds(err);
              if (!wait) throw err;
              emit({ currentFile: `${it.fileName} (chờ ${wait}s)` });
              await sleep(wait * 1000);
            }
          }
          // Checkpoint ONLY after Telegram confirmed a message id.
          markUploaded(it.localIdentifier); doneCount++; progressed = true;
          // Realtime: show the file in Files/Gallery/Home right now.
          if (sender.storageChannelId) {
            await insertBackedUpFileRealtime(
              sender.storageChannelId, it, confirmed.messageId,
            ).catch((e: any) => emit({ lastError:
              `đã lên Telegram nhưng chưa hiện trong app: ${e?.message ?? e}` }));
          }
          emit({ telegramConnected: true, current: cumulative(),
            lastUploadedFile: it.fileName, lastMessageId: confirmed.messageId,
            lastDestination: confirmed.destination,
            telegramStatus: `upload OK via ${sender.label} → ${confirmed.destination} msg#${confirmed.messageId}` });
        } catch (e: any) { failed++;
          emit({ failed, lastError: `${it.fileName}: ${e?.message ?? e}` });
          if (e instanceof ClientUnavailableError ||
              /client unavailable|not initialized|AUTH_KEY_UNREGISTERED/i.test(String(e?.message ?? e))) {
            await invoke("ios_cleanup_temp_file", { path: it.filePath }).catch(() => {});
            emit({ telegramConnected: false });
            return doneCount; // session gone: stop, do not burn the batch
          } }
        await invoke("ios_cleanup_temp_file", { path: it.filePath }).catch(() => {});
        if (doneCount > 0 && doneCount % 5 === 0 && s.safeModeDelayMs > 0)
          await sleep(s.safeModeDelayMs);
      }
      if (!progressed) break; // all failed: avoid infinite rescan loop
    }
    return doneCount;
  } catch (e: any) {
    emit({ lastError: `backup: ${e?.message ?? e}` });
    return doneCount;
  } finally {
    running = false;
    await invoke("ios_set_keep_screen_on", { enabled: false }).catch(() => {});
    emit({ running: false, currentFile: "" });
  }
}
export async function smartCleanup(): Promise<boolean> {
  const s = loadIosSettings();
  if (!s.pendingDeleteIds.length) return false;
  const ok = await invoke<boolean>("ios_delete_backed_up_assets",
    { assetIds: s.pendingDeleteIds });
  if (ok) { s.pendingDeleteIds = []; saveIosSettings(s); }
  return ok;
}
