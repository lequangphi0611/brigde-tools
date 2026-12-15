import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { sealAad } from "../../../../../shared/seal-aad.ts";
import type { StoredJiraLink, StoredJiraPat } from "../application/jira-connection-repository.port.ts";
import { JIRA_CLOUD_KIND, JIRA_PAT_KIND, jiraCloudContext, jiraPatContext } from "../application/jira-pat-seal.ts";
import { decodeJiraCloudSecret, encodeJiraCloudSecret, maskJiraApiToken, parseJiraApiToken, parseJiraEmail } from "../domain/jira-cloud-auth.ts";
import { SqliteJiraConnectionRepository } from "./sqlite-jira-connection-repository.ts";

const T0 = "2026-12-11T01:00:00.000Z";
const T1 = "2026-12-11T02:00:00.000Z";
const URL_A = "https://jira.example.test";
const link = (userId: number, jiraKey = `JIRAUSER${10100 + userId}`): StoredJiraLink => ({ userId, jiraKey, jiraName: `u${userId}.jira`, displayName: `User ${userId}`, linkedAt: T0, refreshedAt: T0 });
const pat = (userId: number, sealedToken = `v1:aaaaaaaa:i${userId}:c:t`): StoredJiraPat => ({ userId, sealedToken, tokenHint: "…WXYZ", jiraBaseUrl: URL_A, rejectedReason: null, createdAt: T0, updatedAt: T0 });

describe("089 SqliteJiraConnectionRepository (D-3, AC-20)", () => {
  let db: Database;
  let repo: SqliteJiraConnectionRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteJiraConnectionRepository(db);
  });

  it("liên kết: null khi chưa có; insertLink rồi linkOf/linkOwnerOf trả đúng; displayName null giữ null", () => {
    expect(repo.linkOf(7)).toBeNull();
    expect(repo.linkOwnerOf("JIRAUSER10107")).toBeNull();
    expect(repo.insertLink(link(7))).toBe(true);
    expect(repo.insertLink({ ...link(8), displayName: null })).toBe(true);
    expect(repo.linkOf(7)).toEqual(link(7));
    expect(repo.linkOf(8)).toEqual({ ...link(8), displayName: null });
    expect(repo.linkOwnerOf("JIRAUSER10107")).toBe(7);
    expect(repo.linkOwnerOf("jirauser10107")).toBeNull();
  });

  it("một-một: insertLink trùng userId hoặc trùng jiraKey → false, không ném, không đổi hàng cũ", () => {
    repo.insertLink(link(7, "K1"));
    expect(repo.insertLink(link(8, "K1"))).toBe(false);
    expect(repo.insertLink(link(7, "K2"))).toBe(false);
    expect(repo.listLinks()).toEqual([link(7, "K1")]);
    expect(() => db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, linked_at, refreshed_at) VALUES (9, 'K1', 'n', 't', 't')").run()).toThrow(/UNIQUE/);
  });

  it("refreshLink đổi tên + refreshedAt, giữ key và linkedAt; không có liên kết thì không làm gì", () => {
    repo.insertLink(link(7));
    repo.refreshLink(7, "renamed", null, T1);
    expect(repo.linkOf(7)).toEqual({ ...link(7), jiraName: "renamed", displayName: null, refreshedAt: T1 });
    repo.refreshLink(99, "x", "y", T1);
    expect(repo.linkOf(99)).toBeNull();
  });

  it("listLinks theo linkedAt rồi userId; deleteLink idempotent", () => {
    repo.insertLink({ ...link(9), linkedAt: T1 });
    repo.insertLink(link(8));
    repo.insertLink(link(7));
    expect(repo.listLinks().map((l) => l.userId)).toEqual([7, 8, 9]);
    expect(repo.deleteLink(8)).toBe(true);
    expect(repo.deleteLink(8)).toBe(false);
    expect(repo.listLinks().map((l) => l.userId)).toEqual([7, 9]);
  });

  it("PAT: null khi chưa có; savePat upsert giữ createdAt, xoá rejected; deletePat idempotent", () => {
    expect(repo.patOf(7)).toBeNull();
    repo.savePat(pat(7));
    expect(repo.patOf(7)).toEqual(pat(7));
    expect(repo.markPatRejected(7, "jira_rejected", pat(7).sealedToken)).toBe(true);
    repo.savePat({ ...pat(7, "v1:bbbbbbbb:x:y:z"), tokenHint: "…MNOP", jiraBaseUrl: "https://jira-b.example.test/jira", createdAt: T1, updatedAt: T1 });
    expect(repo.patOf(7)).toEqual({ ...pat(7, "v1:bbbbbbbb:x:y:z"), tokenHint: "…MNOP", jiraBaseUrl: "https://jira-b.example.test/jira", createdAt: T0, updatedAt: T1, rejectedReason: null });
    expect(repo.deletePat(7)).toBe(true);
    expect(repo.deletePat(7)).toBe(false);
    expect(repo.patOf(7)).toBeNull();
  });

  it("markPatRejected: chỉ khi PAT hiện tại vẫn là sealedToken đó và chưa bị đánh dấu; không đổi updatedAt", () => {
    expect(repo.markPatRejected(7, "jira_rejected", "v1:x")).toBe(false);
    repo.savePat(pat(7));
    expect(repo.markPatRejected(7, "jira_rejected", "v1:other")).toBe(false);
    expect(repo.patOf(7)?.rejectedReason).toBeNull();
    expect(repo.markPatRejected(7, "identity_changed", pat(7).sealedToken)).toBe(true);
    expect(repo.markPatRejected(7, "jira_rejected", pat(7).sealedToken)).toBe(false);
    expect(repo.patOf(7)).toEqual({ ...pat(7), rejectedReason: "identity_changed" });
  });

  it("CHECK: rejected_reason lạ, user_id ≤ 0 bị chặn", () => {
    expect(() => db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, rejected_reason, created_at, updated_at) VALUES (1, 's', 'h', 'u', 'expired', 't', 't')").run()).toThrow(/CHECK/);
    expect(() => db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, created_at, updated_at) VALUES (0, 's', 'h', 'u', 't', 't')").run()).toThrow(/CHECK/);
    expect(() => db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, linked_at, refreshed_at) VALUES (-1, 'k', 'n', 't', 't')").run()).toThrow(/CHECK/);
  });

  it("liên kết + PAT trong một UnitOfWork: liên kết bị từ chối (key đã thuộc người khác) thì không để lại PAT", () => {
    const uow = new SqliteUnitOfWork(db);
    repo.insertLink(link(7, "K1"));
    const ok = uow.run(() => {
      if (!repo.insertLink(link(8, "K1"))) return false;
      repo.savePat(pat(8));
      return true;
    });
    expect(ok).toBe(false);
    expect(repo.patOf(8)).toBeNull();
    expect(repo.linkOf(8)).toBeNull();
    expect(() =>
      uow.run(() => {
        repo.insertLink(link(8, "K2"));
        repo.savePat(pat(8));
        throw new Error("rollback");
      }),
    ).toThrow("rollback");
    expect(repo.linkOf(8)).toBeNull();
    expect(repo.patOf(8)).toBeNull();
  });
});

describe("089 AC-20 niêm phong PAT: ngữ cảnh jira/pat/user:<id>, không bản rõ trong file DB", () => {
  const TOKEN = "e2e-pat-mai-0123456789abcdefWXYZ";
  let dir: string;
  let db: Database;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "bt-jira-pat-"));
    db = openAppStorage({ path: path.join(dir, "app.db") });
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("AAD là bt-jira:v1:pat:user:<id>", () => {
    expect(JIRA_PAT_KIND).toEqual({ namespace: "jira", field: "pat" });
    expect(sealAad(jiraPatContext(7))).toBe("bt-jira:v1:pat:user:7");
  });

  it("mở được với { jira, pat, user:<id> }; không mở được với user khác, namespace ai hay field khác; file DB không chứa token", () => {
    const cipher = new AesGcmSecretCipher(new InMemoryMasterKeyStore());
    const repo = new SqliteJiraConnectionRepository(db);
    const sealed = cipher.seal(TOKEN, jiraPatContext(7)).sealed;
    repo.insertLink(link(7));
    repo.savePat({ ...pat(7, sealed), tokenHint: "…WXYZ" });

    const stored = repo.patOf(7)!;
    expect(cipher.open(stored.sealedToken, jiraPatContext(7))).toEqual({ ok: true, plain: TOKEN });
    expect(cipher.open(stored.sealedToken, jiraPatContext(8)).ok).toBe(false);
    expect(cipher.open(stored.sealedToken, { kind: { namespace: "ai", field: "token" }, subject: "user:7" }).ok).toBe(false);
    expect(cipher.open(stored.sealedToken, { kind: { namespace: "ai", field: "pat" }, subject: "user:7" }).ok).toBe(false);
    expect(cipher.open(stored.sealedToken, { kind: { namespace: "jira", field: "token" }, subject: "user:7" }).ok).toBe(false);

    // Hoán đổi sealed_token giữa hai người → không mở được (không bao giờ ra token của người khác).
    repo.insertLink(link(8));
    repo.savePat(pat(8, stored.sealedToken));
    expect(cipher.open(repo.patOf(8)!.sealedToken, jiraPatContext(8)).ok).toBe(false);

    db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const bytes = readFileSync(path.join(dir, "app.db"));
    for (const needle of [TOKEN, "0123456789abcdef", Buffer.from(TOKEN).toString("base64").slice(0, 24), Buffer.from(TOKEN).toString("hex")]) {
      expect(bytes.includes(Buffer.from(needle, "utf8")), `app.db chứa ${needle.length} ký tự của token`).toBe(false);
    }
    const columns = db.raw.prepare("SELECT * FROM worklog_jira_pat").all().concat(db.raw.prepare("SELECT * FROM worklog_jira_link").all());
    expect(JSON.stringify(columns)).not.toContain("0123456789abcdef");
  });
});

// ---- 102: cột flavor (migration 0027), relink, gói niêm phong Cloud (D-5, D-6, AC-12) ----

describe("102 SqliteJiraConnectionRepository: flavor, relink (D-5, D-6, AC-12)", () => {
  let db: Database;
  let repo: SqliteJiraConnectionRepository;
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteJiraConnectionRepository(db);
  });
  const ACC = "712020:e2e-mai-0001";
  const cloudLink = (userId: number, jiraKey = ACC): StoredJiraLink => ({ ...link(userId, jiraKey), jiraName: jiraKey, flavor: "cloud" });
  const column = (table: string, userId: number) => (db.raw.prepare(`SELECT flavor FROM ${table} WHERE user_id = ?`).get(userId) as { flavor: string }).flavor;

  it("liên kết: flavor vắng ghi server, đọc ra vắng (như 089); cloud ghi và đọc cloud", () => {
    repo.insertLink(link(7));
    repo.insertLink(cloudLink(8));
    expect(column("worklog_jira_link", 7)).toBe("server");
    expect(repo.linkOf(7)).toEqual(link(7));
    expect(repo.linkOf(7)).not.toHaveProperty("flavor");
    expect(repo.linkOf(8)).toEqual(cloudLink(8));
    expect(repo.listLinks()).toEqual([link(7), cloudLink(8)]);
    repo.insertLink({ ...link(9), flavor: "server" });
    expect(repo.linkOf(9)).toEqual(link(9));
  });

  it("thông tin đăng nhập: flavor vắng ghi server; cloud ghi/đọc cloud; upsert đổi loại; refreshLink và markPatRejected không đổi loại", () => {
    repo.savePat(pat(7));
    expect(column("worklog_jira_pat", 7)).toBe("server");
    expect(repo.patOf(7)).toEqual(pat(7));
    repo.savePat({ ...pat(7, "v1:cccccccc:x:y:z"), flavor: "cloud", updatedAt: T1 });
    expect(repo.patOf(7)).toEqual({ ...pat(7, "v1:cccccccc:x:y:z"), flavor: "cloud", updatedAt: T1 });
    expect(repo.markPatRejected(7, "jira_rejected", "v1:cccccccc:x:y:z")).toBe(true);
    expect(repo.patOf(7)).toMatchObject({ flavor: "cloud", rejectedReason: "jira_rejected" });
    repo.savePat({ ...pat(7), updatedAt: T1 });
    expect(repo.patOf(7)).toEqual({ ...pat(7), updatedAt: T1 });
    repo.insertLink(cloudLink(7));
    repo.refreshLink(7, ACC, "Mai", T1);
    expect(repo.linkOf(7)).toEqual({ ...cloudLink(7), displayName: "Mai", refreshedAt: T1 });
  });

  it("relink: thay key, tên, displayName, flavor, refreshedAt; giữ linkedAt; key cũ được giải phóng", () => {
    repo.insertLink(link(7, "mai.k"));
    expect(repo.relink(7, { jiraKey: ACC, jiraName: ACC, displayName: "Mai Nguyễn", flavor: "cloud" }, T1)).toBe(true);
    expect(repo.linkOf(7)).toEqual({ userId: 7, jiraKey: ACC, jiraName: ACC, displayName: "Mai Nguyễn", linkedAt: T0, refreshedAt: T1, flavor: "cloud" });
    expect(repo.linkOwnerOf(ACC)).toBe(7);
    expect(repo.linkOwnerOf("mai.k")).toBeNull();
    expect(repo.relink(7, { jiraKey: "mai.k", jiraName: "mai.jira", displayName: null, flavor: "server" }, T1)).toBe(true);
    expect(repo.linkOf(7)).toEqual({ ...link(7, "mai.k"), jiraName: "mai.jira", displayName: null, refreshedAt: T1 });
  });

  it("relink: key thuộc người khác hay người này chưa có liên kết → false, không ném, không đổi hàng nào", () => {
    repo.insertLink(link(7, "mai.k"));
    repo.insertLink(cloudLink(8, ACC));
    const before = repo.listLinks();
    expect(repo.relink(7, { jiraKey: ACC, jiraName: ACC, displayName: null, flavor: "cloud" }, T1)).toBe(false);
    expect(repo.relink(9, { jiraKey: "712020:x", jiraName: "712020:x", displayName: null, flavor: "cloud" }, T1)).toBe(false);
    expect(repo.listLinks()).toEqual(before);
    expect(repo.linkOf(9)).toBeNull();
    // cùng key của chính mình (đổi loại, key trùng) → được
    expect(repo.relink(8, { jiraKey: ACC, jiraName: ACC, displayName: "An", flavor: "cloud" }, T1)).toBe(true);
  });

  it("CHECK: flavor lạ bị chặn ở cả hai bảng", () => {
    expect(() => db.raw.prepare("INSERT INTO worklog_jira_pat (user_id, sealed_token, token_hint, jira_base_url, created_at, updated_at, flavor) VALUES (1, 's', 'h', 'u', 't', 't', 'dc')").run()).toThrow(/CHECK/);
    expect(() => db.raw.prepare("INSERT INTO worklog_jira_link (user_id, jira_key, jira_name, linked_at, refreshed_at, flavor) VALUES (1, 'k', 'n', 't', 't', 'Cloud')").run()).toThrow(/CHECK/);
    repo.insertLink(link(7));
    expect(() => db.raw.prepare("UPDATE worklog_jira_link SET flavor = NULL WHERE user_id = 7").run()).toThrow();
  });
});

describe("102 AC-12 niêm phong Cloud: ngữ cảnh jira/cloud/user:<id>, gói JSON, không bản rõ trong file DB", () => {
  const EMAIL = "mai@example.test";
  const API_TOKEN = "e2e-cloud-mai-0123456789abcdefWXYZ";
  const PAT_TOKEN = "e2e-pat-mai-0123456789abcdefMNOP";
  let dir: string;
  let db: Database;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "bt-jira-cloud-"));
    db = openAppStorage({ path: path.join(dir, "app.db") });
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("AAD là bt-jira:v1:cloud:user:<id>, khác AAD PAT", () => {
    expect(JIRA_CLOUD_KIND).toEqual({ namespace: "jira", field: "cloud" });
    expect(sealAad(jiraCloudContext(7))).toBe("bt-jira:v1:cloud:user:7");
    expect(sealAad(jiraCloudContext(7))).not.toBe(sealAad(jiraPatContext(7)));
  });

  it("gói Cloud lưu ở sealed_token (flavor cloud, token_hint dạng che); mở chỉ với jira/cloud/user:<id>; PAT không mở được bằng ngữ cảnh Cloud", () => {
    const cipher = new AesGcmSecretCipher(new InMemoryMasterKeyStore());
    const repo = new SqliteJiraConnectionRepository(db);
    const email = parseJiraEmail(EMAIL);
    const apiToken = parseJiraApiToken(API_TOKEN);
    if (!email.ok || !apiToken.ok) throw new Error("fixture");
    const plain = encodeJiraCloudSecret({ email: email.email, apiToken: apiToken.apiToken });
    const sealed = cipher.seal(plain, jiraCloudContext(7)).sealed;
    repo.insertLink({ ...link(7, "712020:e2e-mai-0001"), flavor: "cloud" });
    repo.savePat({ ...pat(7, sealed), tokenHint: maskJiraApiToken(apiToken.apiToken), flavor: "cloud" });

    const stored = repo.patOf(7)!;
    expect(stored).toMatchObject({ flavor: "cloud", tokenHint: "…WXYZ" });
    const opened = cipher.open(stored.sealedToken, jiraCloudContext(7));
    expect(opened).toEqual({ ok: true, plain });
    expect(opened.ok && decodeJiraCloudSecret(opened.plain)).toEqual({ email: EMAIL, apiToken: API_TOKEN });
    expect(cipher.open(stored.sealedToken, jiraPatContext(7)).ok).toBe(false);
    expect(cipher.open(stored.sealedToken, jiraCloudContext(8)).ok).toBe(false);
    expect(cipher.open(stored.sealedToken, { kind: { namespace: "ai", field: "cloud" }, subject: "user:7" }).ok).toBe(false);

    const patSealed = cipher.seal(PAT_TOKEN, jiraPatContext(8)).sealed;
    repo.savePat(pat(8, patSealed));
    expect(cipher.open(repo.patOf(8)!.sealedToken, jiraCloudContext(8)).ok).toBe(false);
    expect(cipher.open(repo.patOf(8)!.sealedToken, jiraPatContext(8))).toEqual({ ok: true, plain: PAT_TOKEN });

    db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    const bytes = readFileSync(path.join(dir, "app.db"));
    for (const needle of [API_TOKEN, EMAIL, "0123456789abcdef", plain, Buffer.from(`${EMAIL}:${API_TOKEN}`).toString("base64").slice(0, 24), Buffer.from(API_TOKEN).toString("hex")]) {
      expect(bytes.includes(Buffer.from(needle, "utf8")), `app.db chứa ${needle.length} ký tự của bí mật`).toBe(false);
    }
    const columns = db.raw.prepare("SELECT * FROM worklog_jira_pat").all().concat(db.raw.prepare("SELECT * FROM worklog_jira_link").all());
    expect(JSON.stringify(columns)).not.toMatch(/0123456789abcdef|mai@example/);
  });
});
