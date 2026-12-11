import { describe, expect, it } from "vitest";
import { JIRA_UNREACHABLE_REASONS, type JiraBaseUrl } from "../shared/ports/jira-gateway.port.ts";
import { runJiraGatewayContract } from "../shared/ports/testing/jira-gateway.contract.ts";
import { DEFAULT_FAKE_JIRA_SCRIPT, FakeJiraGateway } from "./fake-jira-gateway.ts";

const BASE = "https://jira.contract-test.example/jira" as JiraBaseUrl;
const opts = { timeoutMs: 10_000 };

runJiraGatewayContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const gateway = new FakeJiraGateway();
    gateway.setScript(scenario);
    return { gateway, baseUrl: BASE, calls: () => gateway.stats().calls };
  },
});

describe("FakeJiraGateway (088 D-4, AC-18)", () => {
  it("mặc định: serverInfo 9.12.0 [9,12,0] Server", async () => {
    expect(DEFAULT_FAKE_JIRA_SCRIPT).toEqual({ serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } });
    expect(await new FakeJiraGateway().checkServer(BASE, opts)).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
  });

  it("đếm mọi lần gọi; đặt kịch bản không xoá bộ đếm; ghi URL lần cuối (chỉ unit); reset về mặc định", async () => {
    const g = new FakeJiraGateway();
    expect(g.stats()).toEqual({ calls: 0 });
    expect(g.lastBaseUrl()).toBeNull();
    await g.checkServer(BASE, opts);
    g.setScript({ status: 500 });
    expect(g.stats()).toEqual({ calls: 1 });
    const other = "http://127.0.0.1:9/x" as JiraBaseUrl;
    expect(await g.checkServer(other, opts)).toEqual({ kind: "http", status: 500 });
    expect(g.stats()).toEqual({ calls: 2 });
    expect(g.lastBaseUrl()).toBe(other);
    g.reset();
    expect(g.stats()).toEqual({ calls: 0 });
    expect(g.lastBaseUrl()).toBeNull();
    expect((await g.checkServer(BASE, opts)).kind).toBe("ok");
  });

  it("serverInfo version sai dạng, không versionNumbers → versionNumbers rỗng", async () => {
    const g = new FakeJiraGateway();
    g.setScript({ serverInfo: { version: "abc" } });
    expect(await g.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "abc", versionNumbers: [], deploymentType: null });
  });

  it("signal đã huỷ → unreachable/timeout, vẫn đếm", async () => {
    const g = new FakeJiraGateway();
    const ac = new AbortController();
    ac.abort();
    expect(await g.checkServer(BASE, { ...opts, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(g.stats().calls).toBe(1);
  });
});
