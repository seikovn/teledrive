import type { TeleFile } from "../types";
import { downloadFileToBuffer } from "../telegram/downloader";
import { uploadFileToTelegram } from "../telegram/uploader";
import { decryptTdlock, encryptTdlock, cacheUnlock } from "./tdlock";

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const neutralName = () =>
  `${crypto.randomUUID().replace(/-/g, "")}.tdlock`;

/** Encrypt one plain file and upload replacement. Original untouched on failure. */
export async function encryptAndUpload(file: TeleFile, password: string, groupId?: string): Promise<TeleFile> {
  const plain = await downloadFileToBuffer(file.channelId, file.messageId, undefined, undefined,
    { segments: file.segments, enc: file.enc, plainSize: file.enc?.plainSize ?? file.size });
  const blob = await encryptTdlock(plain, { name: file.name, mime: file.mime, size: plain.length }, password);
  const name = neutralName();
  const uploaded: any = await uploadFileToTelegram(
    file.channelId, name, blob.length,
    new File([blob.buffer as ArrayBuffer], name, { type: "application/octet-stream" }),
    file.folderPath, undefined, undefined, false, null,
    { captionOverride: "", anonymizedFileName: name });
  const messageId = Number(uploaded?.message?.id ?? uploaded?.id ?? uploaded?.messageId);
  if (!messageId) throw new Error("Encrypted upload did not return a message id");
  return { ...file, name: "Locked file", mime: "application/octet-stream", size: blob.length,
    messageId, segments: undefined, enc: undefined, hash: undefined, thumbnailUrl: undefined,
    lock: { v: 1, kind: "file", groupId } };
}

export async function decryptLockedFile(file: TeleFile, password: string) {
  const blob = await downloadFileToBuffer(file.channelId, file.messageId);
  const out = await decryptTdlock(blob, password);
  cacheUnlock(file.lock?.groupId ?? file.id, password);
  return out; // {meta, data}
}

/** Folder canary: tiny tdlock blob proving password without touching files. */
export async function makeCanary(password: string): Promise<string> {
  return b64(await encryptTdlock(new TextEncoder().encode("TDLOCK_OK"),
    { name: "canary", mime: "text/plain", size: 9 }, password));
}
export async function verifyCanary(canaryB64: string, password: string): Promise<boolean> {
  try {
    const { data } = await decryptTdlock(unb64(canaryB64), password);
    return new TextDecoder().decode(data) === "TDLOCK_OK";
  } catch { return false; }
}
