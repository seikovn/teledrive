import { describe, expect, it } from "vitest";
import { applyFolderColor, normalizeFolderColor } from "../folderColor";
import type { TeleFile } from "../../types";

const folder: TeleFile = {
  id: "f1",
  name: "Docs",
  size: 0,
  mime: "inode/directory",
  folderPath: "/",
  messageId: 0,
  channelId: "-1001",
  uploadedAt: 1,
};
const file: TeleFile = { ...folder, id: "a", name: "a.txt", mime: "text/plain", messageId: 5 };

describe("normalizeFolderColor", () => {
  it("normalizes short and long hex", () => {
    expect(normalizeFolderColor("#ABC")).toBe("#aabbcc");
    expect(normalizeFolderColor("#3B82F6")).toBe("#3b82f6");
  });
  it("rejects invalid colours", () => {
    expect(normalizeFolderColor("red")).toBeNull();
    expect(normalizeFolderColor("#12345")).toBeNull();
    expect(normalizeFolderColor(undefined)).toBeNull();
  });
});

describe("applyFolderColor", () => {
  it("sets colour on the folder entry only and survives JSON round-trip", () => {
    const next = applyFolderColor([folder, file], "f1", "#EF4444");
    expect(next[0].color).toBe("#ef4444");
    expect(next[1].color).toBeUndefined();
    const roundTripped = JSON.parse(JSON.stringify(next)) as TeleFile[];
    expect(roundTripped[0].color).toBe("#ef4444");
  });
  it("clears colour on reset and ignores non-folders", () => {
    const coloured = applyFolderColor([folder, file], "f1", "#22c55e");
    const cleared = applyFolderColor(coloured, "f1", null);
    expect(cleared[0].color).toBeUndefined();
    expect(applyFolderColor([file], "a", "#22c55e")[0].color).toBeUndefined();
  });
});
