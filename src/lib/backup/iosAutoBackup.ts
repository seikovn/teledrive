import { invoke } from "@tauri-apps/api/core";
import { readFile } from "@tauri-apps/plugin-fs";
import { getClient } from "../telegram/client";

export interface IosAutoBackupSettings {
  enabled: boolean; targetType: "saved" | "channel";
  targetChannelId: string; targetChannelTitle: string;
  includeVideos: boolean; maxVideoSizeMB: number; wifiOnly: boolean;
  safeModeDelayMs: number; autoHashtag: boolean; pendingDeleteIds: string[];
}
export const defaultIosSettings: IosAutoBackupSettings = {
  enabled: false, targetType: "saved", targetChannelId: "",
  targetChannelTitle: "Saved Messages", includeVideos: false,
  maxVideoSizeMB: 100, wifiOnly: true, safeModeDelayMs: 1500,
  autoHashtag: true, pendingDeleteIds: [],
};
const SKEY = "teledrive_ios_autobackup_settings";
const UKEY = "teledrive_ios_uploaded_asset_ids";
const store = () => (typeof localStorage !== "undefined" ? localStorage : null);

export function loadIosSettings(): IosAutoBackupSettings {
  try { const r = store()?.getItem(SKEY); return r ? { ...defaultIosSettings, ...JSON.parse(r) } : { ...defaultIosSettings }; }
  catch { return { ...defaultIosSettings }; }
}
export function saveIosSettings(s: IosAutoBackupSettings) { store()?.setItem(SKEY, JSON.stringify(s)); }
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
export interface BackupProgress { running: boolean; current: number; total: number; currentFile: string }
let running = false;
export async function runForegroundIosBackup(
  onProgress: (p: BackupProgress) => void = () => {}): Promise<number> {
  const s = loadIosSettings();
  if (!s.enabled || running) return 0;
  if (s.wifiOnly && !isWifi()) return 0;
  let client: any;
  try { client = getClient(); } catch { return 0; }
  if (!client?.connected) return 0;
  running = true; let done = 0;
  try {
    const items: any[] = await invoke("ios_scan_new_media", {
      uploadedIds: getUploadedIds(), includeVideos: s.includeVideos,
      maxVideoSizeMb: s.maxVideoSizeMB, limit: 30 });
    if (!items?.length) return 0;
    await invoke("ios_set_keep_screen_on", { enabled: true }).catch(() => {});
    const peer = s.targetType === "channel" && s.targetChannelId
      ? await client.getEntity(s.targetChannelId) : "me";
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      onProgress({ running: true, current: i + 1, total: items.length, currentFile: it.fileName });
      const bytes = await readFile(it.filePath);
      const file = new File([bytes], it.fileName);
      await client.sendFile(peer, { file, forceDocument: true, workers: 2,
        caption: buildCaption(it.fileName, it.creationDate, s.autoHashtag) });
      markUploaded(it.localIdentifier); done++;
      await invoke("ios_cleanup_temp_file", { path: it.filePath }).catch(() => {});
      if ((i + 1) % 5 === 0 && s.safeModeDelayMs > 0)
        await new Promise((r) => setTimeout(r, s.safeModeDelayMs));
    }
    return done;
  } finally {
    running = false;
    await invoke("ios_set_keep_screen_on", { enabled: false }).catch(() => {});
    onProgress({ running: false, current: 0, total: 0, currentFile: "" });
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
