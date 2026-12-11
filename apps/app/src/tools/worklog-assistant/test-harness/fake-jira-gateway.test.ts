import { describe, expect, it } from "vitest";
import { JIRA_UNREACHABLE_REASONS, type JiraBaseUrl, type JiraPat } from "../shared/ports/jira-gateway.port.ts";
import { runJiraGatewayContract, runJiraWhoAmIContract } from "../shared/ports/testing/jira-gateway.contract.ts";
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
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0 });
    expect(g.lastBaseUrl()).toBeNull();
    await g.checkServer(BASE, opts);
    g.setScript({ status: 500 });
    expect(g.stats()).toEqual({ calls: 1, myselfCalls: 0 });
    const other = "http://127.0.0.1:9/x" as JiraBaseUrl;
    expect(await g.checkServer(other, opts)).toEqual({ kind: "http", status: 500 });
    expect(g.stats()).toEqual({ calls: 2, myselfCalls: 0 });
    expect(g.lastBaseUrl()).toBe(other);
    g.reset();
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0 });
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

const TOKEN = "fake-pat-0123456789abcdefWXYZ" as JiraPat;

runJiraWhoAmIContract("FakeJiraGateway", {
  unreachable: JIRA_UNREACHABLE_REASONS,
  create: (scenario) => {
    const gateway = new FakeJiraGateway();
    gateway.setMyself(TOKEN, scenario);
    return { gateway, baseUrl: BASE, token: TOKEN, calls: () => gateway.stats().myselfCalls };
  },
});

describe("FakeJiraGateway.whoAmI (089 D-2, D-9, AC-19, AC-24)", () => {
  const J_MAI = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

  it("bảng token → kịch bản; token chưa có → unauthorized; đặt lại cùng token thay kịch bản cũ", async () => {
    const g = new FakeJiraGateway();
    const other = "fake-pat-other-0123456789abcdef" as JiraPat;
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "unauthorized" });
    g.setMyself(TOKEN, { user: J_MAI });
    g.setMyself(other, { status: 503 });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "ok", identity: J_MAI });
    expect(await g.whoAmI(BASE, other, opts)).toEqual({ kind: "http", status: 503 });
    g.setMyself(TOKEN, { status: 401 });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "unauthorized" });
    expect(await g.whoAmI(BASE, other, opts)).toEqual({ kind: "http", status: 503 });
  });

  it("myselfCalls đếm riêng mọi lần whoAmI (mọi token); calls chỉ đếm checkServer; đặt kịch bản không xoá bộ đếm", async () => {
    const g = new FakeJiraGateway();
    await g.whoAmI(BASE, TOKEN, opts);
    g.setMyself(TOKEN, { user: J_MAI });
    await g.whoAmI(BASE, "x-0123456789" as JiraPat, opts);
    await g.checkServer(BASE, opts);
    expect(g.stats()).toEqual({ calls: 1, myselfCalls: 2 });
  });

  it("ghi địa chỉ + token của lần whoAmI cuối (chỉ unit đọc); checkServer không ghi đè", async () => {
    const g = new FakeJiraGateway();
    expect(g.lastWhoAmI()).toBeNull();
    const other = "http://127.0.0.1:9/x" as JiraBaseUrl;
    await g.whoAmI(other, TOKEN, opts);
    await g.checkServer(BASE, opts);
    expect(g.lastWhoAmI()).toEqual({ baseUrl: other, token: TOKEN });
  });

  it("displayName sai dạng → null; key có ký tự điều khiển → not_jira (như adapter)", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: { key: "k", name: "n", displayName: "" } });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "ok", identity: { key: "k", name: "n", displayName: null } });
    g.setMyself(TOKEN, { user: { key: "k\u0001", name: "n" } });
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "not_jira" });
  });

  it("signal đã huỷ → unreachable/timeout, vẫn đếm", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: J_MAI });
    const ac = new AbortController();
    ac.abort();
    expect(await g.whoAmI(BASE, TOKEN, { ...opts, signal: ac.signal })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(g.stats().myselfCalls).toBe(1);
  });

  it("reset: bảng token rỗng, myselfCalls = 0, xoá lần gọi cuối", async () => {
    const g = new FakeJiraGateway();
    g.setMyself(TOKEN, { user: J_MAI });
    await g.whoAmI(BASE, TOKEN, opts);
    g.reset();
    expect(g.stats()).toEqual({ calls: 0, myselfCalls: 0 });
    expect(g.lastWhoAmI()).toBeNull();
    expect(await g.whoAmI(BASE, TOKEN, opts)).toEqual({ kind: "unauthorized" });
  });
});
