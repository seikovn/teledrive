import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  browseLinkedChat,
  linkChat,
  listLinkableChats,
  loadLinkedChats,
  unlinkChat,
  type LinkedChat,
  type LinkedChatFile,
} from "@/lib/telegram/linkedChats";
import { getStorageChannelId } from "@/lib/telegram/channelManager";
import { uploadFileToTelegram } from "@/lib/telegram/uploader";
import { downloadFileFromTelegram } from "@/lib/telegram/downloader";
import type { TelegramChannelRecord } from "@/lib/telegram/rpcClient";
import { useAuthStore } from "@/stores/authStore";
import { formatFileSize } from "@/lib/files/formatSize";

/**
 * Linked groups & channels: browse existing Telegram chats as extra drives.
 * Read-only chats (no post permission) get a badge and no upload control.
 */
export default function LinkedChatsPage() {
  const phone = useAuthStore((s) => s.phoneNumber) ?? "";
  const [linked, setLinked] = useState<LinkedChat[]>(() => loadLinkedChats(phone));
  const [linkable, setLinkable] = useState<TelegramChannelRecord[] | null>(null);
  const [active, setActive] = useState<LinkedChat | null>(null);
  const [files, setFiles] = useState<LinkedChatFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLinked(loadLinkedChats(phone));
  }, [phone]);

  const refreshLinkable = useCallback(async () => {
    setLoading(true);
    try {
      const storageId = await getStorageChannelId(phone);
      setLinkable(await listLinkableChats(phone, storageId));
    } catch (err) {
      toast.error("Could not list your groups and channels");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [phone]);

  const openChat = useCallback(async (chat: LinkedChat) => {
    setActive(chat);
    setFiles([]);
    setLoading(true);
    try {
      setFiles(await browseLinkedChat(chat.id, 100));
    } catch (err) {
      toast.error(`Could not load files from ${chat.title}`);
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleUpload = useCallback(
    async (selected: FileList | null) => {
      if (!active || !active.canPost || !selected?.length) return;
      setUploading(true);
      try {
        for (const file of Array.from(selected)) {
          await uploadFileToTelegram(
            active.id,
            file.name,
            file.size,
            file,
            "/",
            undefined,
            undefined,
            false,
            null,
            { captionOverride: "", allowMultiSegment: false }
          );
        }
        toast.success(`Uploaded to ${active.title}`);
        await openChat(active);
      } catch (err) {
        toast.error("Upload failed");
        console.error(err);
      } finally {
        setUploading(false);
      }
    },
    [active, openChat]
  );

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-lg font-semibold">Linked groups &amp; channels</h1>
          <p className="text-xs text-muted-foreground">
            Browse files in your existing Telegram chats as extra drives.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshLinkable()}
          className="px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-medium cursor-pointer"
        >
          Link a chat
        </button>
      </div>

      {linkable !== null && (
        <section className="mb-6 rounded-2xl border border-border p-3">
          <h2 className="text-sm font-medium mb-2">Your groups &amp; channels</h2>
          {loading && <p className="text-xs text-muted-foreground">Loading…</p>}
          {!loading && linkable.length === 0 && (
            <p className="text-xs text-muted-foreground">No more chats to link.</p>
          )}
          <ul className="divide-y divide-border">
            {linkable.map((record) => (
              <li
                key={record.channelId}
                className="flex items-center gap-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{record.title}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {record.isBroadcast ? "Channel" : "Group"}
                    {!record.canPost && " · Read-only"}
                  </div>
                </div>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-lg bg-muted text-xs font-medium cursor-pointer"
                  onClick={() => {
                    setLinked(linkChat(phone, record));
                    setLinkable((prev) =>
                      (prev ?? []).filter((r) => r.channelId !== record.channelId)
                    );
                  }}
                >
                  Link
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mb-6">
        {linked.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No linked chats yet. Use “Link a chat” to add a group or channel.
          </p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {linked.map((chat) => (
              <li
                key={chat.id}
                className="rounded-2xl border border-border p-3 flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => void openChat(chat)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="text-sm font-medium truncate">{chat.title}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {chat.kind === "channel" ? "Channel" : "Group"}
                    {!chat.canPost && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-muted">
                        Read-only
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                  onClick={() => {
                    setLinked(unlinkChat(phone, chat.id));
                    if (active?.id === chat.id) setActive(null);
                  }}
                >
                  Unlink
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {active && (
        <section className="rounded-2xl border border-border p-3">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 className="text-sm font-semibold truncate">
              {active.title}
              {!active.canPost && (
                <span className="ml-2 px-1.5 py-0.5 rounded bg-muted text-[11px] font-medium">
                  Read-only
                </span>
              )}
            </h2>
            {active.canPost && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleUpload(e.target.files)}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {uploading ? "Uploading…" : "Upload"}
                </button>
              </>
            )}
          </div>
          {loading && <p className="text-xs text-muted-foreground">Loading files…</p>}
          {!loading && files.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No files in the latest 100 messages.
            </p>
          )}
          <ul className="divide-y divide-border">
            {files.map((file) => (
              <li key={file.messageId} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-sm truncate">{file.name}</div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    {formatFileSize(file.size)} ·{" "}
                    {new Date(file.date * 1000).toLocaleDateString()}
                  </div>
                </div>
                <button
                  type="button"
                  className="px-3 py-1.5 rounded-lg bg-muted text-xs font-medium cursor-pointer"
                  onClick={() =>
                    void downloadFileFromTelegram(active.id, file.messageId, file.name)
                  }
                >
                  Download
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
