import { describe, expect, it } from "vitest";
import {
  buildUploadCaption,
  isTeleDriveFileCaption,
  parseChannelMediaMessage,
} from "../channelFileParser";

function msg(caption: string, name = "IMG_7808.png") {
  return {
    id: 42,
    date: 1767225600,
    message: caption,
    media: {
      document: {
        size: 305500,
        mimeType: "image/png",
        attributes: [
          { className: "DocumentAttributeFilename", fileName: name },
        ],
      },
    },
  };
}

describe("discreet upload captions", () => {
  it("root single file is just #td and round-trips", () => {
    const caption = buildUploadCaption({
      folderPath: "/", fileName: "IMG_7808.png", seg: 0, totalSegs: 1,
    });
    expect(caption).toBe("#td");
    const parsed = parseChannelMediaMessage(msg(caption));
    expect(parsed).toMatchObject({
      kind: "single", folderPath: "/", fileName: "IMG_7808.png", isPrimary: true,
    });
  });

  it("folder (incl. unicode/spaces) round-trips discreetly", () => {
    const caption = buildUploadCaption({
      folderPath: "/Ảnh gia đình/2027", fileName: "a.png", seg: 0, totalSegs: 1,
    });
    expect(caption.startsWith("#td.")).toBe(true);
    expect(caption).not.toContain("folder");
    expect(parseChannelMediaMessage(msg(caption))?.folderPath)
      .toBe("/Ảnh gia đình/2027");
  });

  it("multi-segment primary + part round-trip", () => {
    const c0 = buildUploadCaption({
      folderPath: "/Games", fileName: "Cyber Game.iso", seg: 0, totalSegs: 3,
    });
    const c1 = buildUploadCaption({
      folderPath: "/Games", fileName: "Cyber Game.iso", seg: 1, totalSegs: 3,
    });
    expect(c0.startsWith("#td.")).toBe(true);
    expect(c1.startsWith("#tdp.")).toBe(true);
    expect(parseChannelMediaMessage(msg(c0, "Cyber Game.iso.part001")))
      .toMatchObject({ kind: "segment", seg: 0, totalSegs: 3, isPrimary: true, fileName: "Cyber Game.iso", folderPath: "/Games" });
    expect(parseChannelMediaMessage(msg(c1, "Cyber Game.iso.part002")))
      .toMatchObject({ kind: "segment", seg: 1, totalSegs: 3, isPrimary: false });
  });

  it("old JSON captions still parse (single, folder, part)", () => {
    expect(parseChannelMediaMessage(msg('teledrive_file:{"folder":"/"}')))
      .toMatchObject({ kind: "single", folderPath: "/" });
    expect(parseChannelMediaMessage(msg('teledrive_file:{"folder":"/Library"}')))
      .toMatchObject({ folderPath: "/Library" });
    expect(parseChannelMediaMessage(msg(
      'teledrive_file_part:{"folder":"/Games","name":"x.iso","seg":2,"totalSegs":3}',
      "x.iso.part003",
    ))).toMatchObject({ kind: "segment", seg: 2, totalSegs: 3, fileName: "x.iso" });
  });

  it("isTeleDriveFileCaption covers old + new, rejects lookalikes", () => {
    expect(isTeleDriveFileCaption("#td")).toBe(true);
    expect(isTeleDriveFileCaption('teledrive_file:{"folder":"/"}')).toBe(true);
    expect(isTeleDriveFileCaption("#today #Backup")).toBe(false);
    expect(isTeleDriveFileCaption("#tdx")).toBe(false);
    expect(isTeleDriveFileCaption("hello")).toBe(false);
  });

  it("malformed compact captions return null, not crash", () => {
    expect(parseChannelMediaMessage(msg("#td.!!!"))).toBeNull();
    expect(parseChannelMediaMessage(msg("#tdp.Lw.9.3.eA"))).toBeNull();
  });
});
