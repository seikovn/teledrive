import { describe, it, expect, beforeEach } from "vitest";
import { buildCaption, markUploaded, getUploadedIds, loadIosSettings, saveIosSettings, defaultIosSettings, setIosAutoBackupEnabled, resetBackupCheckpoint, insertBackedUpFileRealtime } from "../iosAutoBackup";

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
    const sender = await resolveBackupSender({ ...defaultIosSettings, targetType: "saved" }, {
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
    const sender = await resolveBackupSender({ ...defaultIosSettings, targetType: "saved" }, {
      mode: "rust", waitMs: 10,
      getNativeContext: async () => ({ apiId: 1, sessionString: "s", proxySettings: {} }),
      uploadNative: async () => ({ segments: [] }),
    });
    await expect(sender.send({ localIdentifier: "a", filePath: "/tmp/x.jpg", fileName: "x.jpg" }, "c"))
      .rejects.toThrow(/chưa được Telegram xác nhận/);
  });
});

import { fetchPostableChannels, storageBackupCaption, destinationTitle } from "../iosAutoBackup";
import { isTeleDriveFileCaption, parseChannelMediaMessage } from "../../storage/channelFileParser";
describe("storage channel destination (default, visible in app)", () => {
  it("default destination is TeleDrive Storage", () => {
    expect(defaultIosSettings.targetType).toBe("storage");
    expect(destinationTitle(defaultIosSettings)).toBe("TeleDrive Storage");
    expect(loadIosSettings().targetType).toBe("storage");
  });
  it("destination v2 forces TeleDrive Storage once, then respects choice", () => {
    // Pre-v2 stored settings (no destinationV2): even a set
    // destinationChosen flag is not trusted (picker touch in old builds).
    const legacy = { ...defaultIosSettings, destinationV2: undefined,
      targetType: "saved" as const, destinationChosen: true,
      targetChannelTitle: "Saved Messages" };
    saveIosSettings(legacy);
    const migrated = loadIosSettings();
    expect(migrated.targetType).toBe("storage");
    expect(migrated.destinationV2).toBe(true);
    expect(loadIosSettings().targetType).toBe("storage"); // persisted
    const legacyChannel = { ...legacy, targetType: "channel" as const,
      targetChannelId: "-100999", targetChannelTitle: "Wrong Channel" };
    saveIosSettings(legacyChannel);
    expect(loadIosSettings().targetType).toBe("storage");
    // Choice made after v2 is respected.
    saveIosSettings({ ...defaultIosSettings, targetType: "saved", destinationChosen: true });
    expect(loadIosSettings().targetType).toBe("saved");
  });
  it("picker pins TeleDrive Storage first even if canPost false / missing", async () => {
    const chans = await fetchPostableChannels({ mode: "rust",
      getStorageId: async () => "-1005702966587",
      listChannels: async () => [
        { channelId: "-1001", title: "Other", canPost: true },
        { channelId: "-1002", title: "NoPost", canPost: false }] });
    expect(chans[0]).toEqual({ id: "-1005702966587", title: "TeleDrive Storage" });
    expect(chans.map((c) => c.title)).toEqual(["TeleDrive Storage", "Other"]);
  });
  it("rust sender resolves storage channel, caption indexed + hashtag", async () => {
    const calls: any[] = [];
    const sender = await resolveBackupSender({ ...defaultIosSettings }, {
      mode: "rust", waitMs: 10,
      getNativeContext: async () => ({ apiId: 1, sessionString: "s", proxySettings: {} }),
      getStorageId: async () => "-1005702966587",
      resolveRef: async (_c: any, id: string) => { expect(id).toBe("-1005702966587");
        return { channelId: 5702966587, accessHash: 99 }; },
      uploadNative: async (_c: any, req: any) => { calls.push(req);
        return { segments: [{ messageId: 55 }] }; },
    });
    const it1 = { localIdentifier: "a", filePath: "/tmp/x.jpg", fileName: "x.jpg",
      creationDate: new Date(2026, 0, 5).getTime() };
    const conf = await sender.send(it1, sender.captionFor!(it1, "base"));
    expect(calls[0].channel).toEqual({ channelId: 5702966587, accessHash: 99 });
    expect(calls[0].folderPath).toBe("/iPhone Backup");
    expect(conf.destination).toBe("TeleDrive Storage");
    expect(isTeleDriveFileCaption(calls[0].caption)).toBe(true);
    expect(calls[0].caption).toContain("#2026_01 #iPhone #Backup");
    const parsed = parseChannelMediaMessage({ id: 55, date: 1, message: calls[0].caption,
      mediaKind: "document", size: 10, mimeType: "image/jpeg", fileName: "x.jpg" });
    expect(parsed?.folderPath).toBe("/iPhone Backup");
    expect(parsed?.fileName).toBe("x.jpg");
  });
  it("storage caption marker first", () => {
    expect(storageBackupCaption("x.jpg", 0, true).startsWith("#td.")).toBe(true);
  });
});

describe("realtime insert", () => {
  it("confirmed file inserted into store immediately, /iPhone Backup", async () => {
    const calls: any[] = [];
    await insertBackedUpFileRealtime("-1005702966587",
      { fileName: "2014-03-09 10.35.14.jpg", fileSize: 828000 }, 1234,
      { commit: async (ch: string, f: any) => { calls.push([ch, f]); } });
    expect(calls[0][0]).toBe("-1005702966587");
    expect(calls[0][1]).toMatchObject({ id: "recovered_1234", messageId: 1234,
      folderPath: "/iPhone Backup", size: 828000, mime: "image/jpeg",
      name: "2014-03-09 10.35.14.jpg" });
  });
});
