import { describe, it, expect, beforeEach } from "vitest";
import { buildCaption, markUploaded, getUploadedIds, loadIosSettings } from "../iosAutoBackup";

describe("iosAutoBackup checkpoint", () => {
  beforeEach(() => { const m = new Map<string,string>();
    (globalThis as any).localStorage = { getItem:(k:string)=>m.get(k)??null,
      setItem:(k:string,v:string)=>{m.set(k,v)}, clear:()=>m.clear() }; });
  it("caption has hashtag", () => {
    expect(buildCaption("IMG_1.HEIC", new Date(2026, 0, 5).getTime(), true))
      .toContain("#2026_01 #iPhone #Backup");
    expect(buildCaption("a.jpg", 0, false)).toBe("a.jpg");
  });
  it("markUploaded persists + pending delete, no duplicates", () => {
    markUploaded("id1"); markUploaded("id1"); markUploaded("id2");
    expect(getUploadedIds()).toEqual(["id1", "id2"]);
    expect(loadIosSettings().pendingDeleteIds).toEqual(["id1", "id2"]);
  });
});
