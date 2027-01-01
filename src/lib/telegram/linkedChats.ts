import {
  rpcGetHistory,
  rpcListChannels,
  type TelegramChannelRecord,
  type TelegramMessageRecord,
} from "./rpcClient";
import { canonicalChannelId } from "./peerId";
import { logger } from "@/lib/logger";

/**
 * Linked groups/channels: existing Telegram chats the user links as extra
 * browsable drives, alongside the private TeleDrive storage channel.
 * Links are stored locally per account (phone); browsing reads chat history
 * directly, uploads go through the normal uploader when permitted.
 */
export interface LinkedChat {
  id: string;
  title: string;
  username?: string | null;
  kind: "channel" | "group";
  canPost: boolean;
  linkedAt: number;
}

export interface LinkedChatFile {
  messageId: number;
  name: string;
  mime: string;
  size: number;
  date: number;
  caption: string;
}

const STORAGE_PREFIX = "teledrive_linked_chats_v1_";

function storageKey(phone: string): string {
  return `${STORAGE_PREFIX}${phone || "default"}`;
}

export function loadLinkedChats(phone: string): LinkedChat[] {
  try {
    const raw = localStorage.getItem(storageKey(phone));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((c) => c && typeof c.id === "string" && typeof c.title === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveLinkedChats(phone: string, chats: LinkedChat[]): void {
  try {
    localStorage.setItem(storageKey(phone), JSON.stringify(chats));
  } catch (err) {
    logger.warn("[linkedChats] Failed to persist linked chats:", err);
  }
}

export function linkChat(
  phone: string,
  record: TelegramChannelRecord
): LinkedChat[] {
  const chats = loadLinkedChats(phone);
  const id = canonicalChannelId(record.channelId);
  if (chats.some((c) => c.id === id)) return chats;
  const next = [
    ...chats,
    {
      id,
      title: record.title || "Untitled Chat",
      username: record.username ?? null,
      kind: record.isBroadcast ? ("channel" as const) : ("group" as const),
      canPost: record.canPost,
      linkedAt: Date.now(),
    },
  ];
  saveLinkedChats(phone, next);
  return next;
}

export function unlinkChat(phone: string, id: string): LinkedChat[] {
  const next = loadLinkedChats(phone).filter(
    (c) => c.id !== canonicalChannelId(id)
  );
  saveLinkedChats(phone, next);
  return next;
}

/**
 * Pure filter: chats offered for linking — deduped, excluding the storage
 * channel itself and already-linked chats. Read-only chats stay listed
 * (canPost=false) so they can be browsed.
 */
export function filterLinkableChats(
  records: readonly TelegramChannelRecord[],
  linkedIds: ReadonlySet<string>,
  excludeId?: string | null
): TelegramChannelRecord[] {
  const seen = new Set<string>();
  const excluded = excludeId ? canonicalChannelId(excludeId) : null;
  const out: TelegramChannelRecord[] = [];
  for (const record of records) {
    const id = canonicalChannelId(record.channelId);
    if (seen.has(id) || linkedIds.has(id) || id === excluded) continue;
    seen.add(id);
    out.push({ ...record, channelId: id });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

/** Lists groups/channels the user belongs to (main + archive folders). */
export async function listLinkableChats(
  phone: string,
  excludeId?: string | null
): Promise<TelegramChannelRecord[]> {
  const linkedIds = new Set(loadLinkedChats(phone).map((c) => c.id));
  const all: TelegramChannelRecord[] = [];
  for (const folder of [0, 1]) {
    try {
      all.push(...(await rpcListChannels(folder)));
    } catch (err) {
      logger.warn(`[linkedChats] Dialog list (folder ${folder}) failed:`, err);
    }
  }
  return filterLinkableChats(all, linkedIds, excludeId);
}

/** Pure mapping: media messages → browsable file rows. */
export function mapHistoryToFiles(
  messages: readonly TelegramMessageRecord[]
): LinkedChatFile[] {
  return messages
    .filter((m) => m.hasMedia)
    .map((m) => ({
      messageId: m.id,
      name:
        m.fileName ||
        `${m.mediaKind || "media"}_${m.id}`,
      mime: m.mimeType || "application/octet-stream",
      size: m.size ?? 0,
      date: m.date,
      caption: m.text || "",
    }));
}

export async function browseLinkedChat(
  chatId: string,
  limit = 100,
  offsetId?: number
): Promise<LinkedChatFile[]> {
  const messages = await rpcGetHistory(chatId, { limit, offsetId });
  return mapHistoryToFiles(messages);
}
