import { describe, expect, it } from "vitest";
import { filterLinkableChats, mapHistoryToFiles } from "../linkedChats";
import type { TelegramChannelRecord, TelegramMessageRecord } from "../rpcClient";

function record(partial: Partial<TelegramChannelRecord>): TelegramChannelRecord {
  return {
    channelId: "-1001",
    title: "Chat",
    username: null,
    isCreator: false,
    canPost: true,
    isBroadcast: false,
    isMegagroup: true,
    ...partial,
  };
}

describe("filterLinkableChats", () => {
  it("dedupes, excludes storage + linked, keeps read-only chats", () => {
    const out = filterLinkableChats(
      [
        record({ channelId: "-1001", title: "Storage" }),
        record({ channelId: "-1002", title: "Family", canPost: true }),
        record({ channelId: "-1002", title: "Family dup" }),
        record({ channelId: "-1003", title: "News", isBroadcast: true, canPost: false }),
        record({ channelId: "-1004", title: "Already linked" }),
      ],
      new Set(["-1004"]),
      "-1001"
    );
    expect(out.map((c) => c.title)).toEqual(["Family", "News"]);
    expect(out[1].canPost).toBe(false);
  });
});

describe("mapHistoryToFiles", () => {
  it("keeps media messages as file rows", () => {
    const msg = (partial: Partial<TelegramMessageRecord>): TelegramMessageRecord => ({
      id: 1,
      date: 1700000000,
      text: "",
      message: "",
      hasMedia: true,
      hasThumb: false,
      ...partial,
    });
    const files = mapHistoryToFiles([
      msg({ id: 1, fileName: "a.pdf", mimeType: "application/pdf", size: 10 }),
      msg({ id: 2, hasMedia: false, text: "hello" }),
      msg({ id: 3, mediaKind: "photo", size: 20 }),
    ]);
    expect(files).toHaveLength(2);
    expect(files[0].name).toBe("a.pdf");
    expect(files[1].name).toBe("photo_3");
  });
});
