import { describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraCallOptions, JiraGateway, JiraServerProbe } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway } from "../../../test-harness/fake-jira-gateway.ts";
import { CheckJiraServer, JIRA_CHECK_TIMEOUT_MS } from "./check-jira-server.ts";
import { SetJiraBaseUrl } from "./jira-setup.ts";
import { directUnitOfWork } from "../../../../../shared/testing/direct-unit-of-work.ts";
import { MemorySettingStore } from "../../../../../shared/testing/memory-setting-store.ts";

function setup(gateway: JiraGateway = new FakeJiraGateway()) {
  const settings = new MemorySettingStore();
  const lines: string[] = [];
  const log = (l: string) => lines.push(l);
  return { settings, lines, gateway, check: new CheckJiraServer({ settings, gateway, log }), set: new SetJiraBaseUrl({ settings, log, unitOfWork: directUnitOfWork }) };
}

describe("CheckJiraServer (088 D-2, D-5, AC-11…AC-14, AC-16)", () => {
  it("timeout cố định 10 giây", () => {
    expect(JIRA_CHECK_TIMEOUT_MS).toBe(10_000);
  });

  it("kiểm địa chỉ trong body (đã chuẩn hoá), không lưu gì, log SERVER_CHECK", async () => {
    const g = new FakeJiraGateway();
    const s = setup(g);
    s.set.set("https://jira.example.test", 1);
    const writes = s.settings.writes;
    s.lines.length = 0;
    expect(await s.check.check({ baseUrl: "  https://jira-b.example.test/jira/ " })).toEqual({ ok: true, result: { kind: "ok", version: "9.12.0", pat: "supported" } });
    expect(g.lastBaseUrl()).toBe("https://jira-b.example.test/jira");
    expect(g.stats().calls).toBe(1);
    expect(s.settings.writes).toBe(writes);
    expect(s.settings.values.get("worklog.jiraBaseUrl")).toBe("https://jira.example.test");
    expect(s.lines).toEqual(["[jira] SERVER_CHECK result=ok pat=supported"]);
  });

  it("vắng baseUrl → dùng địa chỉ đã lưu", async () => {
    const g = new FakeJiraGateway();
    const s = setup(g);
    s.set.set("https://jira.example.test/jira", 1);
    expect((await s.check.check({})).ok).toBe(true);
    expect(g.lastBaseUrl()).toBe("https://jira.example.test/jira");
  });

  it("vắng baseUrl và chưa lưu → jira_url_not_set, không gọi cổng, không log", async () => {
    const g = new FakeJiraGateway();
    const s = setup(g);
    expect(await s.check.check({})).toEqual({ ok: false, error: "jira_url_not_set" });
    expect(g.stats().calls).toBe(0);
    expect(s.lines).toEqual([]);
  });

  it("baseUrl không hợp lệ → invalid_jira_url + reason, không gọi cổng (kể cả khi đã lưu địa chỉ)", async () => {
    const g = new FakeJiraGateway();
    const s = setup(g);
    s.set.set("https://jira.example.test", 1);
    expect(await s.check.check({ baseUrl: "jira.example.test" })).toEqual({ ok: false, error: "invalid_jira_url", reason: "not_absolute" });
    expect(await s.check.check({ baseUrl: "   " })).toEqual({ ok: false, error: "invalid_jira_url", reason: "empty" });
    expect(g.stats().calls).toBe(0);
  });

  it.each([
    [{ status: 403 }, { kind: "auth_required" }, "[jira] SERVER_CHECK result=auth_required"],
    [{ redirect: 302 }, { kind: "redirect" }, "[jira] SERVER_CHECK result=redirect"],
    [{ status: 404 }, { kind: "http", status: 404 }, "[jira] SERVER_CHECK result=http status=404"],
    [{ notJira: true }, { kind: "not_jira" }, "[jira] SERVER_CHECK result=not_jira"],
    [{ unreachable: "tls" }, { kind: "unreachable", reason: "tls" }, "[jira] SERVER_CHECK result=unreachable reason=tls"],
    [{ serverInfo: { version: "8.13.5" } }, { kind: "ok", version: "8.13.5", pat: "unsupported" }, "[jira] SERVER_CHECK result=ok pat=unsupported"],
    [{ serverInfo: { version: "1001.0.0", deploymentType: "Cloud" } }, { kind: "ok", version: "1001.0.0", pat: "cloud" }, "[jira] SERVER_CHECK result=ok pat=cloud"],
  ] as const)("kịch bản %j → %j, log chỉ mã", async (script, result, line) => {
    const g = new FakeJiraGateway();
    g.setScript(script);
    const s = setup(g);
    expect(await s.check.check({ baseUrl: "https://jira.example.test" })).toEqual({ ok: true, result });
    expect(s.lines).toEqual([line]);
  });

  it("truyền timeout và signal của người gọi cho cổng", async () => {
    let seen: JiraCallOptions | null = null;
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), listWorklogs: async () => ({ kind: "not_jira", requests: 0 }),
      checkServer: async (_u: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe> => ((seen = opts), { kind: "not_jira" }),
      whoAmI: async () => ({ kind: "not_jira" }),
    };
    const ac = new AbortController();
    await setup(gateway).check.check({ baseUrl: "https://jira.example.test" }, { signal: ac.signal });
    expect(seen).toEqual({ timeoutMs: 10_000, signal: ac.signal });
  });

  it("cổng ném (lỗi lắp ráp) → unreachable/network, không để message đi tiếp", async () => {
    const gateway: JiraGateway = { readIssue: async () => ({ kind: "not_jira" }), addWorklog: async () => ({ kind: "not_jira" }), readWorklog: async () => ({ kind: "not_jira" }), updateWorklogStarted: async () => ({ kind: "not_jira" }), deleteWorklog: async () => ({ kind: "not_jira" }), listWorklogs: async () => ({ kind: "not_jira", requests: 0 }), checkServer: async () => Promise.reject(new Error("boom https://jira.example.test")), whoAmI: async () => ({ kind: "not_jira" }) };
    const s = setup(gateway);
    expect(await s.check.check({ baseUrl: "https://jira.example.test" })).toEqual({ ok: true, result: { kind: "unreachable", reason: "network" } });
    expect(s.lines).toEqual(["[jira] SERVER_CHECK result=unreachable reason=network"]);
  });
});
