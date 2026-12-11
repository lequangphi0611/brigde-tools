import { describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraPat } from "../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway } from "./fake-jira-gateway.ts";
import { worklogAssistantHarness } from "./routes.ts";

const BASE = "https://jira.example.test" as JiraBaseUrl;
const opts = { timeoutMs: 10_000 };

function setup() {
  const jira = new FakeJiraGateway();
  const h = worklogAssistantHarness({ jira });
  const post = (body: unknown) => h.routes.request("/jira", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { jira, h, post };
}

describe("harness Worklog Assistant (088, hợp đồng testing-harness.md)", () => {
  it.each([
    [{ serverInfo: { version: "8.13.5" } }, { kind: "ok", version: "8.13.5", versionNumbers: [8, 13, 5], deploymentType: null }],
    [{ serverInfo: { version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" } }, { kind: "ok", version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" }],
    [{ status: 401 }, { kind: "auth_required", status: 401 }],
    [{ status: 403 }, { kind: "auth_required", status: 403 }],
    [{ status: 400 }, { kind: "http", status: 400 }],
    [{ status: 599 }, { kind: "http", status: 599 }],
    [{ redirect: 300 }, { kind: "redirect", status: 300 }],
    [{ redirect: 399 }, { kind: "redirect", status: 399 }],
    [{ notJira: true }, { kind: "not_jira" }],
    [{ unreachable: "tls" }, { kind: "unreachable", reason: "tls" }],
  ])("POST %j → 200 { ok: true }, fake trả %j", async (body, probe) => {
    const s = setup();
    const res = await s.post(body);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(await s.jira.checkServer(BASE, opts)).toEqual(probe);
  });

  it.each([
    ["{oops"],
    [{}],
    [{ status: 399 }],
    [{ status: 600 }],
    [{ status: 404.5 }],
    [{ redirect: 299 }],
    [{ redirect: 400 }],
    [{ notJira: false }],
    [{ unreachable: "proxy" }],
    [{ serverInfo: { version: "" } }],
    [{ serverInfo: { version: "9", versionNumbers: [-1] } }],
    [{ serverInfo: { version: "9", versionNumbers: [1.5] } }],
    [{ serverInfo: { version: "9", extra: 1 } }],
    [{ serverInfo: { version: "9" }, extra: 1 }],
    [{ status: 500, notJira: true }],
  ])("body sai %j → 400 invalid_body, kịch bản cũ giữ", async (body) => {
    const s = setup();
    await s.post({ status: 500 });
    const res = await s.post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(await s.jira.checkServer(BASE, opts)).toEqual({ kind: "http", status: 500 });
  });

  it("GET → { calls } (không URL); đặt kịch bản không xoá bộ đếm; reset() về mặc định và 0", async () => {
    const s = setup();
    await s.jira.checkServer(BASE, opts);
    await s.post({ notJira: true });
    const res = await s.h.routes.request("/jira");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ calls: 1, myselfCalls: 0 });
    s.h.reset();
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0 });
    expect(await s.jira.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
  });
});

const T = "e2e-pat-mai-0123456789abcdefWXYZ";
const J = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

describe("harness myself (089 D-9, AC-24)", () => {
  const postMyself = (s: ReturnType<typeof setup>, body: unknown) =>
    s.h.routes.request("/jira/myself", { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const who = (s: ReturnType<typeof setup>, token = T) => s.jira.whoAmI(BASE, token as JiraPat, opts);

  it.each([
    [{ token: T, user: J }, { kind: "ok", identity: J }],
    [{ token: T, user: { key: J.key, name: J.name } }, { kind: "ok", identity: { key: J.key, name: J.name, displayName: null } }],
    [{ token: T, status: 401 }, { kind: "unauthorized" }],
    [{ token: T, status: 403 }, { kind: "forbidden" }],
    [{ token: T, status: 400 }, { kind: "http", status: 400 }],
    [{ token: T, status: 503 }, { kind: "http", status: 503 }],
    [{ token: T, status: 599 }, { kind: "http", status: 599 }],
    [{ token: T, redirect: 300 }, { kind: "redirect", status: 300 }],
    [{ token: T, redirect: 399 }, { kind: "redirect", status: 399 }],
    [{ token: T, notJira: true }, { kind: "not_jira" }],
    [{ token: T, unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }],
  ])("POST %j → 200 { ok: true }, whoAmI trả %j", async (body, result) => {
    const s = setup();
    const res = await postMyself(s, body);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true });
    expect(await who(s)).toEqual(result);
  });

  it("đặt theo từng token: token khác không đổi; token chưa có → unauthorized", async () => {
    const s = setup();
    await postMyself(s, { token: T, user: J });
    await postMyself(s, { token: "other-token-1234", status: 500 });
    expect(await who(s)).toEqual({ kind: "ok", identity: J });
    expect(await who(s, "other-token-1234")).toEqual({ kind: "http", status: 500 });
    expect(await who(s, "nobody-0123456789")).toEqual({ kind: "unauthorized" });
  });

  it.each([
    ["{oops"],
    [{}],
    [{ token: T }],
    [{ user: J }],
    [{ token: "", user: J }],
    [{ token: "x".repeat(513), user: J }],
    [{ token: 1, user: J }],
    [{ token: T, user: { key: "", name: "n" } }],
    [{ token: T, user: { key: "k".repeat(256), name: "n" } }],
    [{ token: T, user: { key: "k", name: "" } }],
    [{ token: T, user: { key: "k", name: "n".repeat(256) } }],
    [{ token: T, user: { key: "k", name: "n", displayName: "d".repeat(256) } }],
    [{ token: T, user: { key: "k", name: "n", extra: 1 } }],
    [{ token: T, status: 399 }],
    [{ token: T, status: 600 }],
    [{ token: T, status: 401.5 }],
    [{ token: T, redirect: 299 }],
    [{ token: T, redirect: 400 }],
    [{ token: T, notJira: false }],
    [{ token: T, unreachable: "proxy" }],
    [{ token: T, status: 500, notJira: true }],
    [{ token: T, user: J, extra: 1 }],
  ])("body sai %j → 400 invalid_body, bảng giữ nguyên", async (body) => {
    const s = setup();
    await postMyself(s, { token: T, user: J });
    const res = await postMyself(s, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
    expect(await who(s)).toEqual({ kind: "ok", identity: J });
  });

  it("GET /jira → { calls, myselfCalls } (không token, không URL); đặt myself không xoá bộ đếm; reset() làm bảng rỗng, đếm 0", async () => {
    const s = setup();
    await postMyself(s, { token: T, user: J });
    await who(s);
    await who(s, "nobody-0123456789");
    await s.jira.checkServer(BASE, opts);
    await postMyself(s, { token: T, status: 401 });
    const res = await s.h.routes.request("/jira");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ calls: 1, myselfCalls: 2 });
    expect(text).not.toContain(T);
    s.h.reset();
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0, myselfCalls: 0 });
    expect(await who(s)).toEqual({ kind: "unauthorized" });
  });
});
