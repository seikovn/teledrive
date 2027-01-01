import { describe, it, expect, beforeEach } from "vitest";
import { buildCaption, markUploaded, getUploadedIds, loadIosSettings, saveIosSettings, defaultIosSettings, setIosAutoBackupEnabled, resetBackupCheckpoint } from "../iosAutoBackup";

describe("iosAutoBackup checkpoint", () => {
  beforeEach(() => { const m = new Map<string,string>();
    (globalThis as any).localStorage = { getItem:(k:string)=>m.get(k)??null,
      setItem:(k:string,v:string)=>{m.set(k,v)}, removeItem:(k:string)=>{m.delete(k)},
      clear:()=>m.clear() }; });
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
  it("reset clears checkpoint only, settings preserved", () => {
    saveIosSettings({ ...defaultIosSettings, userStarted: true, wifiOnly: false,
      targetChannelTitle: "Saved Messages" });
    markUploaded("id1"); markUploaded("id2");
    expect(resetBackupCheckpoint()).toBe(2);
    expect(getUploadedIds()).toEqual([]);
    const s = loadIosSettings();
    expect(s.pendingDeleteIds).toEqual([]); // derived list must not outlive checkpoint
    expect(s.userStarted).toBe(true);
    expect(s.wifiOnly).toBe(false);
    expect(s.enabled).toBe(true);
    expect(resetBackupCheckpoint()).toBe(0); // idempotent
  });
});

describe("default-on auto backup", () => {
  it("enabled + videos by default, no manual opt-in", () => {
    expect(defaultIosSettings.enabled).toBe(true);
    expect(defaultIosSettings.includeVideos).toBe(true);
    expect(loadIosSettings().enabled).toBe(true);
  });
  it("migrates old stored opt-in defaults to on", () => {
    saveIosSettings({ ...defaultIosSettings, enabled: false, includeVideos: false });
    const s = loadIosSettings();
    expect(s.enabled).toBe(true); expect(s.includeVideos).toBe(true);
  });
  it("explicit opt-out is respected", () => {
    setIosAutoBackupEnabled(false);
    expect(loadIosSettings().enabled).toBe(false);
  });
});

import { isWifi } from "../iosAutoBackup";
describe("isWifi (WKWebView/VPN unreliable)", () => {
  it("unknown/wifi/ethernet do not block, only explicit cellular", () => {
    expect(isWifi("unknown")).toBe(true);
    expect(isWifi("wifi")).toBe(true);
    expect(isWifi("ethernet")).toBe(true);
    expect(isWifi("cellular")).toBe(false);
  });
});

import { attemptTelegramConnect } from "../iosAutoBackup";
describe("attemptTelegramConnect (connected flag must not gate backup)", () => {
  it("flag true", async () => {
    expect(await attemptTelegramConnect({ connected: true })).toContain("connected");
  });
  it("connect resolves but flag stays false -> proceed", async () => {
    const c = { connected: false, connect: async () => {} };
    expect(await attemptTelegramConnect(c)).toContain("proceeding");
  });
  it("connect throws -> proceed to scan", async () => {
    const c = { connected: false, connect: async () => { throw new Error("boom"); } };
    expect(await attemptTelegramConnect(c)).toContain("proceeding to scan");
  });
  it("connect hangs -> timeout, proceed", async () => {
    const c = { connected: false, connect: () => new Promise(() => {}) };
    expect(await attemptTelegramConnect(c, 20)).toContain("timeout");
  });
  it("no client", async () => {
    expect(await attemptTelegramConnect(null)).toBe("no client");
  });
});

import { waitForClient } from "../iosAutoBackup";
describe("waitForClient (init race, bounded)", () => {
  it("returns once client initializes", async () => {
    let n = 0;
    const c = await waitForClient(() => { if (++n < 3) throw new Error("not initialized"); return { ok: 1 }; }, 1000, 1);
    expect(c.ok).toBe(1);
  });
  it("throws after timeout instead of gating forever", async () => {
    await expect(waitForClient(() => { throw new Error("nope"); }, 10, 1)).rejects.toThrow("nope");
  });
});

import { backupGate, startIosAutoBackup } from "../iosAutoBackup";
describe("upload-first flow (tap -> permission -> progress)", () => {
  it("first use: app open must not auto-run", () => {
    expect(backupGate({ ...defaultIosSettings }, 0, "notDetermined", false)).toBe("needs-start");
    expect(backupGate({ ...defaultIosSettings }, 0, "authorized", false)).toBe("needs-start");
  });
  it("user tap runs; after started, app open auto-resumes", () => {
    expect(backupGate({ ...defaultIosSettings }, 0, "notDetermined", true)).toBe("run");
    expect(backupGate({ ...defaultIosSettings, userStarted: true }, 0, null, false)).toBe("run");
  });
  it("pre-flow user already uploading keeps auto-resuming", () => {
    expect(backupGate({ ...defaultIosSettings }, 30, "authorized", false)).toBe("run");
  });
  it("toggle off stops everything", () => {
    expect(backupGate({ ...defaultIosSettings, enabled: false, userStarted: true }, 30, "authorized", true)).toBe("disabled");
  });
  it("start tap persists consent flag", async () => {
    await startIosAutoBackup();
    expect(loadIosSettings().userStarted).toBe(true);
  });
});

import { resolveBackupSender, ClientUnavailableError, mimeFromName, confirmNativeUpload } from "../iosAutoBackup";
describe("resolveBackupSender (pure-Rust session, build17 root cause)", () => {
  it("rust mode uploads via native session to Saved Messages sentinel", async () => {
    const calls: any[] = [];
    const sender = await resolveBackupSender({ ...defaultIosSettings }, {
      mode: "rust", waitMs: 10,
      getNativeContext: async () => ({ apiId: 1, sessionString: "s", proxySettings: {} }),
      uploadNative: async (_creds: any, req: any) => { calls.push(req); return { segments: [{ messageId: 4242, size: 1, index: 0 }] }; },
    });
    const conf = await sender.send({ localIdentifier: "a1", filePath: "/tmp/x.HEIC", fileName: "x.HEIC" }, "cap");
    expect(calls[0].channel).toEqual({ channelId: 0, accessHash: 0 });
    expect(calls[0].filePath).toBe("/tmp/x.HEIC");
    expect(calls[0].mimeType).toBe("image/heic");
    expect(conf).toEqual({ messageId: 4242, destination: "Saved Messages" });
  });
  it("rust mode without session throws before scan (login-needed)", async () => {
    await expect(resolveBackupSender({ ...defaultIosSettings }, {
      mode: "rust", waitMs: 10, getNativeContext: async () => null,
    })).rejects.toBeInstanceOf(ClientUnavailableError);
  });
  it("gramjs mode without client throws, never proceeds", async () => {
    await expect(resolveBackupSender({ ...defaultIosSettings }, {
      mode: "gramjs", waitMs: 10,
      getClient: () => { throw new Error("TelegramClient not initialized. Call initClient first."); },
    })).rejects.toBeInstanceOf(ClientUnavailableError);
  });
  it("mimeFromName", () => { expect(mimeFromName("a.MOV")).toBe("video/quicktime"); });
});

describe("confirmNativeUpload (no fake progress)", () => {
  it("accepts confirmed message id", () => {
    expect(confirmNativeUpload({ segments: [{ messageId: 7 }] }, "Saved Messages"))
      .toEqual({ messageId: 7, destination: "Saved Messages" });
  });
  it("rejects empty segments / missing id so checkpoint is not marked", () => {
    expect(() => confirmNativeUpload({ segments: [] }, "Saved Messages")).toThrow(/chưa được Telegram xác nhận/);
    expect(() => confirmNativeUpload({ segments: [{ messageId: 0 }] }, "Saved Messages")).toThrow();
    expect(() => confirmNativeUpload(null, "Saved Messages")).toThrow();
  });
  it("sender throws when native upload returns no confirmation", async () => {
    const sender = await resolveBackupSender({ ...defaultIosSettings }, {
      mode: "rust", waitMs: 10,
      getNativeContext: async () => ({ apiId: 1, sessionString: "s", proxySettings: {} }),
      uploadNative: async () => ({ segments: [] }),
    });
    await expect(sender.send({ localIdentifier: "a", filePath: "/tmp/x.jpg", fileName: "x.jpg" }, "c"))
      .rejects.toThrow(/chưa được Telegram xác nhận/);
  });
});
