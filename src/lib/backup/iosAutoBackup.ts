import { invoke } from "@tauri-apps/api/core";
import { readFile } from "@tauri-apps/plugin-fs";
import { getClient } from "../telegram/client";
import { getPlatform } from "../platform";

export interface IosAutoBackupSettings {
  enabled: boolean; userOptedOut?: boolean; targetType: "saved" | "channel";
  targetChannelId: string; targetChannelTitle: string;
  includeVideos: boolean; maxVideoSizeMB: number; wifiOnly: boolean;
  safeModeDelayMs: number; autoHashtag: boolean; pendingDeleteIds: string[];
}
// Auto-backup is ON by default (opt-out in Settings): open app -> iOS asks
// photo permission -> allow -> everything uploads, no manual selection.
export const defaultIosSettings: IosAutoBackupSettings = {
  enabled: true, targetType: "saved", targetChannelId: "",
  targetChannelTitle: "Saved Messages", includeVideos: true,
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
    return merged;
  } catch { return { ...defaultIosSettings }; }
}
export function saveIosSettings(s: IosAutoBackupSettings) { store()?.setItem(SKEY, JSON.stringify(s)); }
export function setIosAutoBackupEnabled(enabled: boolean) {
  const s = loadIosSettings();
  s.enabled = enabled; s.userOptedOut = !enabled; saveIosSettings(s);
  if (enabled) void ensureIosAutoBackup();
  else pauseIosAutoBackup();
}
export function getUploadedIds(): string[] {
  try { return JSON.parse(store()?.getItem(UKEY) || "[]"); } catch { return []; }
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
export function isWifi(): boolean {
  const c = (navigator as any)?.connection;
  return !c?.type || c.type === "wifi";
}
export async function fetchPostableChannels() {
  const client: any = getClient();
  const dialogs = await client.getDialogs({ limit: 100 });
  return dialogs.filter((d: any) => d.isChannel &&
    (d.entity?.creator || d.entity?.adminRights?.postMessages))
    .map((d: any) => ({ id: String(d.id ?? ""), title: d.title || "Channel" }));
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
}
const idle: BackupProgress = { running: false, paused: false, current: 0, total: 0,
  currentFile: "", failed: 0, auth: null, waitingWifi: false, done: false,
  lastError: "", lastAttemptAt: 0, enabled: true };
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
  void ensureIosAutoBackup();
}

const BATCH = 30;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function floodWaitSeconds(err: any): number {
  const m = String(err?.message ?? err ?? "").match(/FLOOD_WAIT_?(\d+)|wait of (\d+) seconds/i);
  return m ? Number(m[1] ?? m[2]) : 0;
}

/** Entry point on app open (authenticated): request permission if needed,
 *  then upload the whole library in checkpointed batches until done. */
export async function ensureIosAutoBackup(): Promise<number> {
  emit({ lastAttemptAt: Date.now() });
  if (getPlatform() !== "ios" || running) return 0;
  const s = loadIosSettings();
  emit({ enabled: s.enabled });
  if (!s.enabled) { emit({ lastError: "disabled in settings" }); return 0; }
  const auth = await photoAuthStatus(true); // triggers iOS prompt first time
  emit({ auth });
  if (auth !== "authorized" && auth !== "limited") return 0;
  return runForegroundIosBackup();
}

export async function runForegroundIosBackup(
  onProgress: (p: BackupProgress) => void = () => {}): Promise<number> {
  const unsub = subscribeBackupProgress(onProgress);
  try { return await runLoop(); } finally { unsub(); }
}

async function runLoop(): Promise<number> {
  const s = loadIosSettings();
  if (!s.enabled || running || getPlatform() !== "ios") return 0;
  if (s.wifiOnly && !isWifi()) { emit({ waitingWifi: true }); return 0; }
  let client: any;
  try { client = getClient(); } catch (e: any) {
    emit({ lastError: `telegram client: ${e?.message ?? e}` }); return 0; }
  if (!client?.connected) { emit({ lastError: "telegram not connected yet (will retry)" }); return 0; }
  running = true; pauseRequested = false;
  let doneCount = 0; let failed = 0; let grandTotal = 0;
  emit({ running: true, paused: false, waitingWifi: false, done: false, failed: 0 });
  try {
    await invoke("ios_set_keep_screen_on", { enabled: true }).catch(() => {});
    const peer = s.targetType === "channel" && s.targetChannelId
      ? await client.getEntity(s.targetChannelId) : "me";
    // Loop batches until the library is fully checkpointed (thousands OK).
    for (;;) {
      if (pauseRequested) { emit({ paused: true }); break; }
      const res: any = await invoke("ios_scan_new_media", {
        uploadedIds: getUploadedIds(), includeVideos: s.includeVideos,
        maxVideoSizeMb: s.maxVideoSizeMB, limit: BATCH });
      const items: any[] = res?.items ?? [];
      if (res?.status) emit({ auth: res.status });
      if (!grandTotal) grandTotal = res?.total ?? items.length;
      emit({ total: grandTotal, current: doneCount });
      if (!items.length) { emit({ done: true }); break; }
      let progressed = false;
      for (const it of items) {
        if (pauseRequested) break;
        emit({ current: doneCount + 1, total: grandTotal, currentFile: it.fileName });
        try {
          const bytes = await readFile(it.filePath);
          const file = new File([bytes], it.fileName);
          for (;;) {
            try {
              await client.sendFile(peer, { file, forceDocument: true, workers: 2,
                caption: buildCaption(it.fileName, it.creationDate, s.autoHashtag) });
              break;
            } catch (err) {
              const wait = floodWaitSeconds(err);
              if (!wait) throw err;
              emit({ currentFile: `${it.fileName} (chờ ${wait}s)` });
              await sleep(wait * 1000);
            }
          }
          markUploaded(it.localIdentifier); doneCount++; progressed = true;
        } catch { failed++; emit({ failed }); }
        await invoke("ios_cleanup_temp_file", { path: it.filePath }).catch(() => {});
        if (doneCount > 0 && doneCount % 5 === 0 && s.safeModeDelayMs > 0)
          await sleep(s.safeModeDelayMs);
      }
      if (!progressed) break; // all failed: avoid infinite rescan loop
    }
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
