import { describe, expect, it } from "vitest";
import type { JiraBaseUrl } from "../shared/ports/jira-gateway.port.ts";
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
    expect(await res.json()).toEqual({ calls: 1 });
    s.h.reset();
    expect(await (await s.h.routes.request("/jira")).json()).toEqual({ calls: 0 });
    expect(await s.jira.checkServer(BASE, opts)).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
  });
});
