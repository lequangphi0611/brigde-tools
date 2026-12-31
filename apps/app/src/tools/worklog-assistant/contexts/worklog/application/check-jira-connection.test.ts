import { AesGcmSecretCipher } from "../../../../../shared/infrastructure/secrets/aes-gcm-secret-cipher.ts";
import { InMemoryMasterKeyStore } from "../../../../../shared/infrastructure/secrets/in-memory-master-key-store.ts";
import { describe, expect, it } from "vitest";
import type { JiraCallOptions, JiraGateway } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { jiraConnectionFixture } from "../infrastructure/testing/jira-connection-fixture.ts";
import { CheckJiraConnection } from "./check-jira-connection.ts";
import { JiraCredentials } from "./jira-credentials.ts";
import { GetJiraConnection, SaveJiraToken } from "./jira-connection.ts";

const kernel = () => {
  const masterKeys = new InMemoryMasterKeyStore();
  return { masterKeys, cipher: new AesGcmSecretCipher(masterKeys) };
};

const URL_A = "https://jira.example.test";
const URL_B = "https://jira-b.example.test/jira";
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };
const MAI = 7;

function setup(gateway?: JiraGateway) {
  const f = jiraConnectionFixture(kernel());
  const jira = new FakeJiraGateway();
  jira.setMyself(T_MAI, { user: J_MAI });
  f.setJiraUrl(URL_A);
  const g = gateway ?? jira;
  const credentials = new JiraCredentials(f.deps);
  return {
    ...f,
    jira,
    save: new SaveJiraToken({ ...f.deps, gateway: jira }),
    get: new GetJiraConnection(f.deps),
    check: new CheckJiraConnection({ credentials, gateway: g, connection: new GetJiraConnection(f.deps), log: f.deps.log }),
  };
}

describe("CheckJiraConnection (089 D-4, AC-21)", () => {
  it("chưa có PAT → not_connected; chưa đặt địa chỉ → jira_url_not_set; không gọi gateway, không log", async () => {
    const s = setup();
    expect(await s.check.check(MAI)).toEqual({ ok: false, error: "not_connected" });
    s.settings.values.clear();
    expect(await s.check.check(MAI)).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(s.jira.stats().myselfCalls).toBe(0);
    expect(s.lines).toEqual([]);
  });

  it("ok cùng key → result ok, connection connected, làm mới tên; log PAT_CHECK result=ok; gọi tới địa chỉ đã gắn với token đã lưu", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.jira.setMyself(T_MAI, { user: { ...J_MAI, displayName: "Mai (đổi tên)" } });
    s.lines.length = 0;
    const r = await s.check.check(MAI);
    expect(r).toMatchObject({ ok: true, result: { kind: "ok" }, view: { state: "connected", link: { displayName: "Mai (đổi tên)" } } });
    expect(s.jira.lastWhoAmI()).toEqual({ baseUrl: URL_A, token: T_MAI });
    expect(s.jira.stats().myselfCalls).toBe(2);
    expect(s.lines).toEqual(["[jira] PAT_CHECK by=7 result=ok"]);
  });

  it("401 → jira_rejected; lần sau không gọi gateway (needs_reentry)", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.jira.setMyself(T_MAI, { status: 401 });
    s.lines.length = 0;
    expect(await s.check.check(MAI)).toMatchObject({ ok: true, result: { kind: "unauthorized" }, view: { state: "needs_reentry", reason: "jira_rejected", masked: "…WXYZ" } });
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected", "[jira] PAT_CHECK by=7 result=unauthorized"]);
    expect(await s.check.check(MAI)).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.jira.stats().myselfCalls).toBe(2);
  });

  it("key khác → result identity_changed, needs_reentry identity_changed", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.jira.setMyself(T_MAI, { user: { key: "JIRAUSER99999", name: "x" } });
    s.lines.length = 0;
    expect(await s.check.check(MAI)).toMatchObject({ ok: true, result: { kind: "identity_changed" }, view: { state: "needs_reentry", reason: "identity_changed" } });
    expect(s.lines).toEqual(["[jira] PAT_NEEDS_REENTRY user=7 cause=identity_changed", "[jira] PAT_CHECK by=7 result=identity_changed"]);
  });

  it.each([
    [{ status: 403 }, { kind: "forbidden" }, "[jira] PAT_CHECK by=7 result=forbidden"],
    [{ status: 503 }, { kind: "http", status: 503 }, "[jira] PAT_CHECK by=7 result=http status=503"],
    [{ redirect: 307 }, { kind: "redirect" }, "[jira] PAT_CHECK by=7 result=redirect status=307"],
    [{ notJira: true }, { kind: "not_jira" }, "[jira] PAT_CHECK by=7 result=not_jira"],
    [{ unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }, "[jira] PAT_CHECK by=7 result=unreachable cause=timeout"],
  ] as const)("lỗi tạm %j → %j, không đổi trạng thái", async (script, result, line) => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.jira.setMyself(T_MAI, script);
    s.lines.length = 0;
    expect(await s.check.check(MAI)).toMatchObject({ ok: true, result, view: { state: "connected" } });
    expect(s.lines).toEqual([line]);
    expect(s.repository.patOf(MAI)!.rejectedReason).toBeNull();
  });

  it("đổi địa chỉ hay mất khoá chủ → needs_reentry, không gọi gateway (PAT không bao giờ tới địa chỉ mới)", async () => {
    const s = setup();
    await s.save.save(MAI, T_MAI);
    s.setJiraUrl(URL_B);
    expect(await s.check.check(MAI)).toEqual({ ok: false, error: "needs_reentry" });
    s.setJiraUrl(URL_A);
    s.masterKeys.lose();
    expect(await s.check.check(MAI)).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.jira.stats().myselfCalls).toBe(1);
  });

  it("truyền timeout 10 giây và signal; cổng ném → unreachable/network, không đổi trạng thái", async () => {
    let seen: JiraCallOptions | null = null;
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), listWorklogs: async () => ({ kind: "not_jira", requests: 0 }), checkServer: async () => ({ kind: "not_jira" }), whoAmI: async (_u, _t, o) => ((seen = o), Promise.reject(new Error(`boom ${URL_A} ${T_MAI}`))) };
    const s = setup(gateway);
    await s.save.save(MAI, T_MAI);
    const ac = new AbortController();
    const r = await s.check.check(MAI, { signal: ac.signal });
    expect(seen).toEqual({ timeoutMs: 10_000, signal: ac.signal });
    expect(r).toMatchObject({ ok: true, result: { kind: "unreachable", reason: "network" }, view: { state: "connected" } });
    expect(JSON.stringify([r, s.lines])).not.toMatch(/jira\.example|0123456789abcdef/);
  });
});
