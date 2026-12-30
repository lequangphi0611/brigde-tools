import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps, type Deps } from "../../composition-root.ts";
import type { SpeedHour, Timing } from "../../contexts/monitoring/domain/speed.ts";
import type { ExternalOutcome } from "../../shared/ports/external-calls.port.ts";
import { DEFAULT_SESSION_TOKEN } from "../../test-harness/identity.ts";
import { aroundAll, createApiRouter, type ApiAround } from "../api-route.ts";
import { createApp } from "../app.ts";
import { createSpeedWatch } from "./speed-watch.ts";

describe("createSpeedWatch (222)", () => {
  let now: number;
  let seen: Timing[];
  let watch: ReturnType<typeof createSpeedWatch>;
  let app: Hono;
  /** Gọi hệ ngoài giả: xong khi `finish` được gọi. */
  const external = (service: "jira" | "ai") => {
    const end = watch.calls.start(service, "todo");
    return (outcome: ExternalOutcome) => end(outcome);
  };
  const route = (path: string, handler: () => Promise<Response> | Response) => createApiRouter(app, { around: watch.around }).route("GET", path, { tool: "todo", access: "read" }, handler);
  const rows = () => seen.map((t) => [t.kind, t.name, t.ms, t.outcome]);

  beforeEach(() => {
    now = 1_000;
    seen = [];
    watch = createSpeedWatch({ record: { record: (t) => void seen.push(t) }, monotonicMs: () => now });
    app = new Hono();
  });

  it("AC-2 thời gian của route trừ lúc chờ hệ ngoài; gọi song song thì khoảng chồng nhau chỉ trừ một lần", async () => {
    route("/api/x", async () => {
      now += 30;
      const jira = external("jira");
      now += 100;
      const ai = external("ai");
      now += 200;
      jira("ok");
      now += 1_000;
      ai("failed");
      now += 20;
      const checked = external("jira");
      now += 5_000;
      checked("uncounted");
      await Promise.resolve();
      return new Response("ok");
    });
    await app.request("/api/x");
    expect(rows()).toEqual([
      ["external", "jira", 300, "ok"],
      ["external", "ai", 1_200, "failed"],
      ["request", "GET /api/x", 50, "ok"],
    ]);
  });

  it("AC-1 route 5xx hay ném lỗi là hỏng; bị chặn 401, 403 thì không tính; 4xx khác vẫn tính", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const status of [200, 401, 403, 404, 500]) route(`/api/s${status}`, () => new Response(null, { status }));
    route("/api/throws", () => {
      throw new Error("x");
    });
    for (const p of ["s200", "s401", "s403", "s404", "s500", "throws"]) await app.request(`/api/${p}`);
    expect(seen.map((t) => [t.name, t.outcome])).toEqual([["GET /api/s200", "ok"], ["GET /api/s404", "ok"], ["GET /api/s500", "failed"], ["GET /api/throws", "failed"]]);
  });

  it("lần gọi còn dang dở khi route đã trả lời vẫn được trừ tới lúc đó; kết thúc hai lần chỉ tính một; việc nền không thuộc request nào", async () => {
    let end: (o: ExternalOutcome) => void = () => {};
    route("/api/x", () => {
      now += 10;
      end = external("ai");
      now += 500;
      return new Response();
    });
    await app.request("/api/x");
    now += 100;
    end("ok");
    end("failed");
    const background = external("jira");
    now += 7;
    background("limited");
    expect(rows()).toEqual([["request", "GET /api/x", 10, "ok"], ["external", "ai", 600, "ok"], ["external", "jira", 7, "limited"]]);
  });

  it("aroundAll: móc đứng trước bao ngoài, response và lỗi đi qua nguyên vẹn", async () => {
    const order: string[] = [];
    const hook = (name: string): ApiAround => async (_c, _r, run) => {
      order.push(`${name}>`);
      try {
        return await run();
      } finally {
        order.push(`<${name}`);
      }
    };
    const res = new Response();
    const around = aroundAll(hook("a"), hook("b"));
    expect(await around({} as never, {} as never, async () => (order.push("route"), res))).toBe(res);
    expect(order).toEqual(["a>", "b>", "route", "<b", "<a"]);
    const error = new Error("x");
    await expect(around({} as never, {} as never, () => Promise.reject(error))).rejects.toBe(error);
  });
});

describe("đo tốc độ trong app (222)", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  let deps: Deps;
  let app: ReturnType<typeof createApp>;
  const send = (method: string, path: string, body?: unknown, signedIn = true) =>
    app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(signedIn ? { cookie: `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const harness = async (path: string, body: unknown) => expect((await app.request(`/__test__${path}`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) })).ok, path).toBe(true);
  const hours = async () => ((await (await app.request("/__test__/speed")).json()) as { hours: SpeedHour[] }).hours;
  const counts = async (kind: string) => (await hours()).filter((h) => h.kind === kind).map((h) => [h.tool, h.name, h.count, h.failed]);

  beforeEach(() => {
    deps = buildDeps("fake");
    app = createApp(deps);
  });

  it("AC-1 mọi route đều được đo theo đường khai báo, kể cả GET; route số đo, luồng đẩy và request chưa đăng nhập thì không", async () => {
    await send("GET", "/api/todo/board");
    await send("GET", "/api/todo/board");
    await send("GET", "/api/issues/khong-co");
    await send("GET", "/api/todo/board", undefined, false);
    await send("POST", "/api/usage", { tool: "todo" });
    await send("POST", "/api/client-errors", { tool: "todo", code: "render_failed" });
    expect(await counts("request")).toEqual([["todo", "GET /api/todo/board", 2, 0], ["translator", "GET /api/issues/:id", 1, 0]]);
  });

  it("AC-3 GitHub và AI: lần gọi lúc quét và lúc dịch, tính cả lần hỏng; AC-4 job dịch chờ bao lâu", async () => {
    const issue = { nodeId: "I_A", repo: "acme/web", number: 12, url: "https://ghes.example/acme/web/issues/12", title: "題名", body: "本文", assignees: [], updatedAt: "2026-11-20T10:00:00Z" };
    await harness("/github/issues", []);
    await harness("/poll", {});
    await harness("/github/issues", [issue]);
    await harness("/clock", { now: "2026-12-01T03:00:00Z" });
    await harness("/poll", {});
    await harness("/clock", { now: "2026-12-01T03:22:00Z" });
    await harness("/translator/failures", { count: 1, reason: "process_failed", detail: "unreachable" });
    await harness("/translate", {});
    await harness("/github/failures", { count: 1, reason: "network" });
    await harness("/poll", {});
    const rows = (await hours()).filter((h) => h.hour === "2026-12-01T03:00:00.000Z");
    expect(rows.map((h) => [h.kind, h.tool, h.name, h.failed])).toEqual([["external", "translator", "ai", 1], ["external", "translator", "github", 1], ["wait", "translator", "translate", 0]]);
    expect(rows[2]).toMatchObject({ count: 1, maxMs: 22 * 60_000 });
  });

  it("AC-2 chờ vì hệ ngoài mà không phải một lần gọi cũng được trừ: dùng chung lần gọi GitHub của người khác, kiểm Claude CLI", async () => {
    const issue = { nodeId: "I_A", repo: "acme/web", number: 12, url: "https://ghes.example/acme/web/issues/12", title: "題名", body: "本文", assignees: [], updatedAt: "2026-11-20T10:00:00Z" };
    await harness("/github/issues", [issue]);
    await harness("/poll", {});
    const slow = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 1_200));
    const real = deps.github.fetchIssueDetails.bind(deps.github);
    const details = vi.spyOn(deps.github, "fetchIssueDetails").mockImplementation(async (ids) => slow(await real(ids)));
    vi.spyOn(deps.harness!.claudeCliProbe, "check").mockImplementation(() => slow({ status: "ok", version: "1" }));
    const statuses = await Promise.all([send("POST", "/api/issues/I_A/load", {}), send("POST", "/api/issues/I_A/load", {}), send("POST", "/api/status/checks", {})]);
    expect(statuses.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(details).toHaveBeenCalledTimes(1);
    const rows = (await hours()).filter((h) => h.kind === "request");
    expect(rows.map((h) => [h.name, h.count, h.slower[0]])).toEqual([["POST /api/issues/:id/load", 2, 0], ["POST /api/status/checks", 1, 0]]);
  });

  it("AC-2 đọc channel mà Slack bảo đợi một giây: đếm một lần bị bảo chậm lại, route không bị tính là chậm", async () => {
    const api = "/api/slack-catchup";
    for (const [method, path, body] of [
      ["PUT", "/admin/domain", { domain: "congty.enterprise.slack.com" }],
      ["POST", "/admin/workspaces", { name: "A", host: "duan-a.slack.com" }],
      ["PUT", "/connections/1", { token: "xoxp-fake-workspace-a-0000000000000000AAAA" }],
    ] as const) expect((await send(method, api + path, body)).status, path).toBe(200);
    deps.harness!.slackCatchup.slack.failNext({ kind: "rate_limited", retryAfterSec: 1 });
    const started = performance.now();
    expect((await send("GET", `${api}/channels`)).status).toBe(200);
    expect(performance.now() - started).toBeGreaterThan(950);
    const rows = await hours();
    expect(rows.find((h) => h.kind === "external" && h.name === "slack")).toMatchObject({ failed: 0, limited: 1 });
    expect(rows.find((h) => h.name === `GET ${api}/channels`)).toMatchObject({ count: 1, slower: [0, 0, 0, 0, 0] });
    expect(rows.find((h) => h.name === `GET ${api}/channels`)!.maxMs).toBeLessThan(800);
  });

  it("không ghi được số đo: response giữ nguyên; reset xoá số đo, kể cả số đang gộp", async () => {
    await send("GET", "/api/todo/board");
    await app.request("/__test__/reset", { method: "POST" });
    expect(await hours()).toEqual([]);
    deps.storage.raw.exec("DROP TABLE speed_hour");
    expect((await send("GET", "/api/todo/board")).status).toBe(200);
  });
});
