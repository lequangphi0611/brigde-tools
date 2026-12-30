import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { describe, expect, it } from "vitest";
import type { SealContext, SecretCipher } from "../../../../../shared/ports/secret-cipher.port.ts";
import { MasterKeyStoreError } from "../../../../../shared/ports/master-key-store.port.ts";
import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraPat, JiraWhoAmI } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { DeleteJiraToken, GetJiraConnection, SaveJiraToken } from "./jira-connection.ts";
import { jiraPatContext } from "./jira-pat-seal.ts";

const kernel = () => {
  const masterKeys = new InMemoryMasterKeyStore();
  return { masterKeys, cipher: new AesGcmSecretCipher(masterKeys) };
};

const URL_A = "https://jira.example.test";
const URL_B = "https://jira-b.example.test/jira";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const T_MAI2 = "e2e-pat-mai2-0123456789abcdefMNOP";
const T_AN = "e2e-pat-an-0123456789abcdefQRST";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const J_AN = { key: "JIRAUSER10102", name: "an.jira-zq", displayName: "An Tran (Jira)" };
const MAI = 7;
const AN = 8;
/** Mọi chuỗi bí mật: token, phần giữa, key/name Jira, host, dạng che. */
const SECRETS = [T_MAI, T_MAI2, T_AN, "0123456789abcdef", "JIRAUSER1010", J_MAI.name, J_AN.name, "jira.example.test", "jira-b.example.test"];

function setup(options: { cipher?: SecretCipher; gateway?: JiraGateway } = {}) {
  const f = jiraConnectionFixture(options.cipher ? { ...kernel(), cipher: options.cipher } : kernel());
  const jira = new FakeJiraGateway();
  jira.setMyself(T_MAI, { user: J_MAI });
  jira.setMyself(T_MAI2, { user: J_MAI });
  jira.setMyself(T_AN, { user: J_AN });
  const gateway = options.gateway ?? jira;
  f.setJiraUrl(URL_A);
  return {
    ...f,
    jira,
    get: new GetJiraConnection(f.deps),
    save: new SaveJiraToken({ ...f.deps, gateway }),
    del: new DeleteJiraToken(f.deps),
  };
}
const noSecrets = (value: unknown, extra: string[] = []) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const s of [...SECRETS, ...extra]) expect(text, `chứa ${s}`).not.toContain(s);
};

describe("GetJiraConnection (089 D-4, D-6)", () => {
  it("chưa đặt địa chỉ Jira → jira_url_not_set", () => {
    const s = setup();
    s.settings.values.clear();
    expect(s.get.read(MAI)).toEqual({ ok: false, error: "jira_url_not_set" });
  });

  it("chưa từng lưu → { state: not_connected, link: null }; không gọi Jira, không log", () => {
    const s = setup();
    expect(s.get.read(MAI)).toEqual({ ok: true, view: { state: "not_connected", link: null } });
    expect(s.jira.stats().myselfCalls).toBe(0);
    expect(s.lines).toEqual([]);
  });
});

describe("SaveJiraToken (089 D-4, AC-21)", () => {
  it("lần đầu: gọi whoAmI tới địa chỉ hiện tại, tạo liên kết, lưu PAT niêm phong gắn địa chỉ, trả view đã kết nối", async () => {
    const s = setup();
    s.clock.set("2026-12-11T01:00:00.000Z");
    const r = await s.save.save(MAI, `  ${T_MAI}\n`);
    const view = { state: "connected", masked: "…WXYZ", updatedAt: "2026-12-11T01:00:00.000Z", link: { displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(r).toEqual({ ok: true, view });
    expect(s.jira.lastWhoAmI()).toEqual({ baseUrl: URL_A, token: T_MAI });
    expect(s.jira.stats().myselfCalls).toBe(1);
    const pat = s.repository.patOf(MAI)!;
    expect(pat.jiraBaseUrl).toBe(URL_A);
    expect(pat.tokenHint).toBe("…WXYZ");
    expect(pat.sealedToken).not.toContain(T_MAI);
    expect(s.deps.cipher.open(pat.sealedToken, jiraPatContext(MAI))).toEqual({ ok: true, plain: T_MAI });
    expect(s.repository.linkOf(MAI)).toEqual({ userId: MAI, jiraKey: J_MAI.key, jiraName: J_MAI.name, displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z", refreshedAt: "2026-12-11T01:00:00.000Z" });
    expect(s.get.read(MAI)).toEqual({ ok: true, view });
    expect(s.lines).toEqual(["[jira] PAT_SAVED by=7 link=created"]);
    noSecrets(r);
  });

  it("thay token cùng tài khoản Jira: giữ linkedAt, làm mới tên, xoá đánh dấu, log link=kept", async () => {
    const s = setup();
    s.clock.set("2026-12-11T01:00:00.000Z");
    await s.save.save(MAI, T_MAI);
    s.repository.markPatRejected(MAI, "jira_rejected", s.repository.patOf(MAI)!.sealedToken);
    s.jira.setMyself(T_MAI2, { user: { ...J_MAI, name: "mai.renamed", displayName: "Mai N." } });
    s.clock.set("2026-12-11T02:00:00.000Z");
    const r = await s.save.save(MAI, T_MAI2);
    expect(r).toEqual({ ok: true, view: { state: "connected", masked: "…MNOP", updatedAt: "2026-12-11T02:00:00.000Z", link: { displayName: "Mai N.", linkedAt: "2026-12-11T01:00:00.000Z" } } });
    expect(s.repository.linkOf(MAI)).toMatchObject({ jiraName: "mai.renamed", refreshedAt: "2026-12-11T02:00:00.000Z" });
    expect(s.repository.patOf(MAI)).toMatchObject({ rejectedReason: null, createdAt: "2026-12-11T01:00:00.000Z", updatedAt: "2026-12-11T02:00:00.000Z" });
    expect(s.lines.at(-1)).toBe("[jira] PAT_SAVED by=7 link=kept");
  });

  it("chưa đặt địa chỉ → jira_url_not_set; token sai dạng → invalid_token; không gọi Jira, không lưu", async () => {
    const s = setup();
    s.settings.values.clear();
    expect(await s.save.save(MAI, T_MAI)).toEqual({ ok: false, error: "jira_url_not_set" });
    s.setJiraUrl(URL_A);
    for (const bad of ["abc def ghi", "1234567", "", "x".repeat(513), "abcdéfgh"]) expect(await s.save.save(MAI, bad)).toEqual({ ok: false, error: "invalid_token" });
    expect(s.jira.stats().myselfCalls).toBe(0);
    expect(s.repository.patOf(MAI)).toBeNull();
    expect(s.lines).toEqual(["[jira] PAT_SAVE_REFUSED by=7 reason=jira_url_not_set", ...Array(5).fill("[jira] PAT_SAVE_REFUSED by=7 reason=invalid_token")]);
  });

  it.each([
    [{ status: 401 }, { kind: "unauthorized" }, "reason=unauthorized"],
    [{ status: 403 }, { kind: "forbidden" }, "reason=forbidden"],
    [{ status: 503 }, { kind: "http", status: 503 }, "reason=http status=503"],
    [{ redirect: 302 }, { kind: "redirect" }, "reason=redirect status=302"],
    [{ notJira: true }, { kind: "not_jira" }, "reason=not_jira"],
    [{ unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }, "reason=unreachable cause=timeout"],
  ] as const)("whoAmI %j → jira_check_failed %j; không lưu gì (kể cả 401), một lần gọi", async (script, check, logTail) => {
    const s = setup();
    s.jira.setMyself(T_MAI, script);
    expect(await s.save.save(MAI, T_MAI)).toEqual({ ok: false, error: "jira_check_failed", check });
    expect(s.jira.stats().myselfCalls).toBe(1);
    expect(s.repository.patOf(MAI)).toBeNull();
    expect(s.repository.linkOf(MAI)).toBeNull();
    expect(s.lines).toEqual([`[jira] PAT_SAVE_REFUSED by=7 ${logTail}`]);
  });

  it("token lạ (không có trong bảng của Jira) → unauthorized", async () => {
    const s = setup();
    expect(await s.save.save(MAI, "e2e-pat-nobody-0123456789abcdefKLMN")).toEqual({ ok: false, error: "jira_check_failed", check: { kind: "unauthorized" } });
  });

  it("cổng ném (lỗi lắp ráp) → jira_check_failed unreachable/network, message không đi tiếp", async () => {
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), listWorklogs: async () => ({ kind: "not_jira", requests: 0 }), checkServer: async () => ({ kind: "not_jira" }), whoAmI: async () => Promise.reject(new Error(`boom ${URL_A} ${T_MAI}`)) };
    const s = setup({ gateway });
    const r = await s.save.save(MAI, T_MAI);
    expect(r).toEqual({ ok: false, error: "jira_check_failed", check: { kind: "unreachable", reason: "network" } });
    noSecrets([r, s.lines]);
  });

  it("đã liên kết, token của người Jira khác → identity_mismatch; PAT cũ giữ nguyên byte, liên kết giữ", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    const before = { pat: s.repository.patOf(MAI), link: s.repository.linkOf(MAI) };
    expect(await s.save.save(MAI, T_AN)).toEqual({ ok: false, error: "identity_mismatch" });
    expect({ pat: s.repository.patOf(MAI), link: s.repository.linkOf(MAI) }).toEqual(before);
    expect(s.lines.at(-1)).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=identity_mismatch");
  });

  it("key đã thuộc tài khoản app khác → identity_linked_elsewhere; người lưu không có liên kết, không PAT", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    expect(await s.save.save(AN, T_MAI)).toEqual({ ok: false, error: "identity_linked_elsewhere" });
    expect(s.repository.linkOf(AN)).toBeNull();
    expect(s.repository.patOf(AN)).toBeNull();
    expect(s.get.read(AN)).toEqual({ ok: true, view: { state: "not_connected", link: null } });
    expect(s.lines.at(-1)).toBe("[jira] PAT_SAVE_REFUSED by=8 reason=identity_linked_elsewhere");
  });

  it("hai người lưu cùng key đồng thời → đúng một thành công, người kia identity_linked_elsewhere, không để lại PAT", async () => {
    const pending: Array<() => void> = [];
    const jira = new FakeJiraGateway();
    jira.setMyself(T_MAI, { user: J_MAI });
    jira.setMyself(T_MAI2, { user: J_MAI });
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), listWorklogs: async () => ({ kind: "not_jira", requests: 0 }),
      checkServer: (u, o) => jira.checkServer(u, o),
      whoAmI: (u: JiraBaseUrl, t: JiraPat, o: JiraCallOptions) => new Promise<JiraWhoAmI>((resolve) => pending.push(() => void jira.whoAmI(u, t, o).then(resolve))),
    };
    const s = setup({ gateway });
    const a = s.save.save(MAI, T_MAI);
    const b = s.save.save(AN, T_MAI2);
    await new Promise((r) => setTimeout(r, 0));
    expect(pending).toHaveLength(2);
    pending.forEach((go) => go());
    const results = await Promise.all([a, b]);
    expect(results.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual(["identity_linked_elsewhere", "ok"]);
    const linked = s.repository.listLinks();
    expect(linked).toHaveLength(1);
    const loser = linked[0]!.userId === MAI ? AN : MAI;
    expect(s.repository.patOf(loser)).toBeNull();
    expect(s.repository.linkOf(loser)).toBeNull();
  });

  it("niêm phong lỗi (không ghi được khoá chủ) → secret_store_unavailable; không lưu gì", async () => {
    const cipher: SecretCipher = {
      seal: () => {
        throw new MasterKeyStoreError("EACCES");
      },
      open: () => ({ ok: false, reason: "master_key_missing" }),
    };
    const s = setup({ cipher });
    expect(await s.save.save(MAI, T_MAI)).toEqual({ ok: false, error: "secret_store_unavailable" });
    expect(s.repository.patOf(MAI)).toBeNull();
    expect(s.repository.linkOf(MAI)).toBeNull();
    expect(s.lines).toEqual(["[jira] PAT_SAVE_REFUSED by=7 reason=secret_store_unavailable"]);
  });

  it("niêm phong bằng đúng ngữ cảnh jira/pat/user:<id>", async () => {
    const seen: SealContext[] = [];
    const s0 = jiraConnectionFixture(kernel());
    const cipher: SecretCipher = { seal: (p, c) => (seen.push(c), s0.deps.cipher.seal(p, c)), open: (x, c) => s0.deps.cipher.open(x, c) };
    const s = setup({ cipher });
    await s.save.save(MAI, T_MAI);
    expect(seen).toEqual([{ kind: { namespace: "jira", field: "pat" }, subject: "user:7" }]);
  });

  it("gửi whoAmI tới địa chỉ hiện tại (đổi địa chỉ rồi lưu lại → địa chỉ mới, PAT gắn địa chỉ mới)", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.setJiraUrl(URL_B);
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "url_changed", masked: "…WXYZ" } });
    expect((await s.save.save(MAI, T_MAI)).ok).toBe(true);
    expect(s.jira.lastWhoAmI()).toEqual({ baseUrl: URL_B, token: T_MAI });
    expect(s.repository.patOf(MAI)!.jiraBaseUrl).toBe(URL_B);
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "connected" } });
  });

  it("truyền timeout 10 giây và signal của người gọi cho cổng", async () => {
    let seen: JiraCallOptions | null = null;
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), listWorklogs: async () => ({ kind: "not_jira", requests: 0 }), checkServer: async () => ({ kind: "not_jira" }), whoAmI: async (_u, _t, o) => ((seen = o), { kind: "not_jira" }) };
    const s = setup({ gateway });
    const ac = new AbortController();
    await s.save.save(MAI, T_MAI, { signal: ac.signal });
    expect(seen).toEqual({ timeoutMs: 10_000, signal: ac.signal });
  });

  it("mất khoá chủ: đọc thành needs_reentry secret_unreadable (giữ dạng che, liên kết); lưu lại cùng tài khoản thì kết nối", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.masterKeys.lose();
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "needs_reentry", reason: "secret_unreadable", masked: "…WXYZ", link: { displayName: J_MAI.displayName } } });
    expect(await s.save.save(MAI, T_AN)).toEqual({ ok: false, error: "identity_mismatch" });
    expect((await s.save.save(MAI, T_MAI)).ok).toBe(true);
    expect(s.get.read(MAI)).toMatchObject({ ok: true, view: { state: "connected" } });
  });
});

describe("DeleteJiraToken (089 D-4, AC-21)", () => {
  it("xoá PAT, giữ liên kết; idempotent; log PAT_DELETED chỉ khi có PAT", async () => {
    const s = setup();
    s.clock.set("2026-12-11T01:00:00.000Z");
    await s.save.save(MAI, T_MAI);
    s.lines.length = 0;
    const view = { state: "not_connected", link: { displayName: J_MAI.displayName, linkedAt: "2026-12-11T01:00:00.000Z" } };
    expect(s.del.delete(MAI)).toEqual({ ok: true, view });
    expect(s.del.delete(MAI)).toEqual({ ok: true, view });
    expect(s.repository.patOf(MAI)).toBeNull();
    expect(s.repository.linkOf(MAI)).not.toBeNull();
    expect(s.lines).toEqual(["[jira] PAT_DELETED by=7"]);
    expect(s.del.delete(AN)).toEqual({ ok: true, view: { state: "not_connected", link: null } });
    expect(s.lines).toHaveLength(1);
  });

  it("sau khi xoá vẫn chỉ nhận token của đúng tài khoản Jira đã liên kết", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.del.delete(MAI);
    expect(await s.save.save(MAI, T_AN)).toEqual({ ok: false, error: "identity_mismatch" });
    expect((await s.save.save(MAI, T_MAI)).ok).toBe(true);
  });

  it("chưa đặt địa chỉ: vẫn xoá PAT, trả jira_url_not_set", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.settings.values.clear();
    expect(s.del.delete(MAI)).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(s.repository.patOf(MAI)).toBeNull();
  });
});

describe("AC-22 log không lộ bí mật (lưu/từ chối/xoá)", () => {
  it("mọi dòng chỉ mã", async () => {
    const s = setup();
    await s.save.save(MAI, "bad token");
    await s.save.save(MAI, T_MAI);
    await s.save.save(MAI, T_AN);
    await s.save.save(AN, T_MAI);
    s.jira.setMyself(T_AN, { unreachable: "tls" });
    await s.save.save(AN, T_AN);
    s.del.delete(MAI);
    expect(s.lines.length).toBeGreaterThan(4);
    noSecrets(s.lines, ["…WXYZ", J_MAI.displayName, J_AN.displayName, "https://"]);
    for (const l of s.lines) expect(l).toMatch(/^\[jira\] [A-Z_]+( [a-z]+=[a-z0-9_]+)+$/);
  });
});
