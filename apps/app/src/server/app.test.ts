import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { createApp } from "./app.ts";
import { DEFAULT_SESSION_TOKEN, withSessionCookie } from "../test-harness/identity.ts";
import { InMemoryMasterKeyStore } from "../shared/infrastructure/secrets/in-memory-master-key-store.ts";

const snap = (nodeId: string, over: Record<string, unknown> = {}) => ({
  nodeId, repo: "acme/web", number: 12, url: "https://ghes.example/acme/web/issues/12", title: "題名", body: "本文", assignees: [], updatedAt: "2026-11-20T10:00:00Z", ...over,
});

let deps: Deps;
let app: ReturnType<typeof createApp>;
const post = (path: string, body?: unknown) =>
  app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });

/** BASELINE rồi nạp issue mới (đã có comment) và dịch. */
async function seedTranslated(nodeId: string) {
  await post("/reset");
  await post("/github/issues", []);
  await post("/poll");
  await post("/github/issues", [
    snap(nodeId, {
      comments: [{ nodeId: "c1", author: "tanaka", body: "コメント", createdAt: "2026-11-20T10:00:00Z", updatedAt: "2026-11-20T10:00:00Z" }],
    }),
  ]);
  await post("/poll");
  await post("/translate");
}

beforeEach(() => {
  deps = buildDeps("fake");
  app = withSessionCookie(createApp(deps), deps.identity.cookieName, DEFAULT_SESSION_TOKEN); // 029: qua cổng phiên bằng admin mặc định
});

describe("AC-20 kiểm Host", () => {
  it("Host lạ -> 403, không có dữ liệu issue", async () => {
    await seedTranslated("I_A");
    for (const path of ["/api/issues/I_A", "/api/issues", "/api/health", "/", "/__test__/toasts"]) {
      const res = await app.request(path, { headers: { host: "evil.example:4317" } });
      expect(res.status).toBe(403);
      expect(await res.text()).not.toContain("I_A");
    }
  });

  it("localhost, 127.0.0.1, [::1] với cổng bất kỳ không bị chặn", async () => {
    for (const host of ["localhost:4317", "127.0.0.1:4317", "localhost:5173", "[::1]:4317", "localhost", "LOCALHOST:1"]) {
      expect((await app.request("/api/health", { headers: { host } })).status).toBe(200);
    }
  });

  it("tên giả có tiền tố/hậu tố hợp lệ vẫn bị chặn", async () => {
    for (const host of ["localhost.evil.example", "evil-localhost", "127.0.0.1.evil.example:80", "[::2]:4317"]) {
      expect((await app.request("/api/health", { headers: { host } })).status).toBe(403);
    }
  });
});

describe("032 AC-4 kiểm Host theo chế độ mạng", () => {
  const status = async (host: string) => (await app.request("/api/health", { headers: { host } })).status;
  it("lan: nhận host đã khai (không phân biệt hoa thường), từ chối hậu tố/tiền tố/rỗng; loopback luôn nhận", async () => {
    deps.harness!.network.set({ kind: "lan", hosts: ["bridge-pc", "192.168.1.20"] });
    for (const h of ["localhost:4317", "127.0.0.1:4317", "[::1]:4317", "bridge-pc", "BRIDGE-PC:4317", "192.168.1.20:4317"]) expect(await status(h), h).toBe(200);
    for (const h of ["evil.example", "bridge-pc.evil.example", "xbridge-pc", "bridge-pc.", "192.168.1.21:4317", "0.0.0.0:4317"]) expect(await status(h), h).toBe(403);
    const denied = await app.request("/api/health", { headers: { host: "evil.example" } });
    expect(await denied.json()).toEqual({ error: "forbidden_host" });
  });
  it("loopback (mặc định): từ chối host LAN, kể cả file tĩnh", async () => {
    for (const p of ["/", "/login", "/invite/abc", "/api/health", "/api/session", "/api/invites/abc", "/api/events"]) {
      const res = await app.request(p, { headers: { host: "bridge-pc:4317" } });
      expect(res.status, p).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden_host" });
    }
  });
  it("lan: GET /login và /invite/* công khai qua host LAN, không phiên vẫn 401 ở route khác", async () => {
    deps.harness!.network.set({ kind: "lan", hosts: ["bridge-pc"] });
    const bare = createApp(deps);
    const h = { host: "bridge-pc:4317" };
    for (const p of ["/login", "/invite/abc"]) expect((await bare.request(p, { headers: h })).status, p).not.toBe(403); // trang tĩnh: 200 khi đã build web (e2e), 404 khi chưa có web/dist
    for (const p of ["/api/issues", "/api/admin/invites", "/api/status", "/api/queue", "/api/events"]) expect((await bare.request(p, { headers: h })).status, p).toBe(401);
    expect((await bare.request("/api/session", { headers: h })).status).toBe(200);
  });
});

describe("AC-21 CSP", () => {
  it("response của trang có script-src 'self' và object-src 'none' (kể cả khi web/dist chưa build)", async () => {
    const res = await app.request("/issues/I_A");
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
  });
});

describe("129 AC-12 index.html không cache theo heuristic", () => {
  it("/, /index.html và đường dự phòng SPA trả index.html kèm Cache-Control: no-cache; asset băm thì không", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bt-web-"));
    try {
      mkdirSync(path.join(dir, "assets"));
      writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Bridge Tools</title>");
      writeFileSync(path.join(dir, "assets", "index-abc123.js"), "console.log(1)");
      const web = createApp(buildDeps("fake"), { webRoot: path.relative(process.cwd(), dir) });
      for (const p of ["/", "/index.html", "/mot-duong-spa", "/issues/I_A"]) {
        const res = await web.request(p);
        expect(res.status, p).toBe(200);
        expect(res.headers.get("content-type"), p).toContain("text/html");
        expect(await res.text(), p).toContain("<title>Bridge Tools</title>");
        expect(res.headers.get("cache-control"), p).toBe("no-cache");
        expect(res.headers.get("content-security-policy"), p).toContain("script-src 'self'");
      }
      const asset = await web.request("/assets/index-abc123.js");
      expect(asset.status).toBe(200);
      expect(asset.headers.get("content-type")).toContain("javascript");
      expect(asset.headers.get("cache-control")).not.toBe("no-cache");
      const health = await web.request("/api/health");
      expect(health.headers.get("cache-control")).not.toBe("no-cache");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("199 AC-8 server trả file tĩnh", () => {
  const JS = `console.log(${JSON.stringify("x".repeat(3000))})`;
  const CSS = `.a{}\n`.repeat(400);
  const IMMUTABLE = "public, max-age=31536000, immutable";
  async function withWeb(run: (web: ReturnType<typeof createApp>) => Promise<void>) {
    const dir = mkdtempSync(path.join(tmpdir(), "bt-web-"));
    try {
      mkdirSync(path.join(dir, "assets"));
      writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>Bridge Tools</title>");
      writeFileSync(path.join(dir, "assets", "tool-todo-abc123.js"), JS);
      writeFileSync(path.join(dir, "assets", "index-abc123.css"), CSS);
      await run(createApp(buildDeps("fake"), { webRoot: path.relative(process.cwd(), dir) }));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const files = [
    ["/assets/tool-todo-abc123.js", JS],
    ["/assets/index-abc123.css", CSS],
  ] as const;

  it("file không có dưới /assets/ → 404 no-store, không phải index.html", async () => {
    await withWeb(async (web) => {
      for (const p of ["/assets/tool-todo-cu.js", "/assets/cu.css", "/assets/a/b.js", "/assets/"]) {
        const res = await web.request(p, { headers: { "accept-encoding": "gzip" } });
        expect(res.status, p).toBe(404);
        expect(res.headers.get("cache-control"), p).toBe("no-store");
        expect(await res.text(), p).not.toContain("Bridge Tools");
      }
    });
  });

  it("file JS/CSS có thật, nhận gzip → nén, immutable; giải nén ra đúng nội dung", async () => {
    await withWeb(async (web) => {
      for (const [p, body] of files) {
        const res = await web.request(p, { headers: { "accept-encoding": "gzip, deflate, br" } });
        expect(res.status, p).toBe(200);
        expect(res.headers.get("content-encoding"), p).toBe("gzip");
        expect(res.headers.get("vary"), p).toBe("Accept-Encoding");
        expect(res.headers.get("cache-control"), p).toBe(IMMUTABLE);
        expect(gunzipSync(Buffer.from(await res.arrayBuffer())).toString(), p).toBe(body);
      }
    });
  });

  it("không nhận gzip → bản gốc, cùng Cache-Control", async () => {
    await withWeb(async (web) => {
      for (const [p, body] of files) {
        const res = await web.request(p);
        expect(res.status, p).toBe(200);
        expect(res.headers.get("content-encoding"), p).toBeNull();
        expect(res.headers.get("cache-control"), p).toBe(IMMUTABLE);
        expect(await res.text(), p).toBe(body);
      }
    });
  });

  it("/api/* (kể cả luồng đẩy) không nén dù nhận gzip", async () => {
    await withWeb(async (web) => {
      const signed = withSessionCookie(web, deps.identity.cookieName, DEFAULT_SESSION_TOKEN);
      const headers = { "accept-encoding": "gzip" };
      expect((await signed.request("/api/health", { headers })).headers.get("content-encoding")).toBeNull();
      const abort = new AbortController();
      const events = await signed.request("/api/events", { headers, signal: abort.signal });
      expect(events.headers.get("content-type")).toContain("text/event-stream");
      expect(events.headers.get("content-encoding")).toBeNull();
      abort.abort();
      await events.body?.cancel();
    });
  });
});

describe("AC-24 API không khớp route", () => {
  it("/api/khong-co -> 404 JSON not_found", async () => {
    const res = await app.request("/api/khong-co");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "not_found" });
  });
  it("mọi method", async () => {
    const res = await app.request("/api/issues/a/b/c", { method: "POST" });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});

describe("GET /api/issues/:id và /api/issues (AC-23, AC-14 phần API)", () => {
  it("id không có -> 404 issue_not_found", async () => {
    const res = await app.request("/api/issues/khong-co-issue-nay");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "issue_not_found" });
  });

  it("200 đúng hợp đồng, không lộ hash/sourceHash/model/attempts", async () => {
    await seedTranslated("I_A");
    const res = await app.request("/api/issues/I_A");
    expect(res.status).toBe(200);
    const text = await res.text();
    for (const key of ["hash", "sourceHash", "model", "attempts"]) expect(text).not.toContain(`"${key}"`);
    const body = JSON.parse(text);
    expect(body.issue).toEqual({
      id: "I_A", projectId: "org:fake/1", repo: "acme/web", number: 12, url: "https://ghes.example/acme/web/issues/12",
      closed: false, contentsLoaded: true, ghUpdatedAt: "2026-11-20T10:00:00Z", listening: true, notScannedSince: null, contentsCleanedAt: null,
    });
    expect(body.contents.map((c: { kind: string }) => c.kind)).toEqual(["title", "body", "comment"]);
    expect(body.contents[0]).toMatchObject({ id: "title:I_A", source: "題名", translation: { text: "[vi] 題名", stale: false }, job: null });
    expect(body.contents[2]).toMatchObject({ author: "tanaka", source: "コメント" });
  });

  it("AC-17: node id có +, /, = đi qua %2F (Hono giải mã :id)", async () => {
    const id = "MDU6SXNzdWUx+/ab=";
    await seedTranslated(id);
    const res = await app.request(`/api/issues/${encodeURIComponent(id)}`);
    expect(res.status).toBe(200);
    expect((await res.json()).issue.id).toBe(id);
  });

  it("danh sách: issue đã tải nội dung, mới nhất trước", async () => {
    await seedTranslated("I_A");
    const res = await app.request("/api/issues");
    expect(res.status).toBe(200);
    const { issues } = await res.json();
    expect(issues).toEqual([
      { id: "I_A", repo: "acme/web", number: 12, closed: false, ghUpdatedAt: "2026-11-20T10:00:00Z", titleSource: "題名", titleTranslation: { text: "[vi] 題名", stale: false }, unread: true, lastTranslatedAt: expect.any(String), matchedByNumber: false, pinned: false },
    ]);
  });
});

describe("010 AC-3 GET /api/issues với tham số lọc", () => {
  it("200 đúng hình Q-5, mặc định state open", async () => {
    await seedTranslated("I_A");
    const res = await app.request("/api/issues");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["counts", "filter", "issues", "nextOmittedUpdatedAt", "pinned", "project", "projects", "relevantTab", "total"]);
    expect(body.nextOmittedUpdatedAt).toBeNull();
    expect(body).toMatchObject({
      total: 1,
      counts: { open: 1, closed: 0 },
      projects: [{ seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, scan: { state: "on", pausedAt: null } }],
      project: { seq: 1, title: "Fake Project" },
      filter: { state: "open", project: 1, q: null, view: "all" },
      relevantTab: false,
    });
    expect(body.issues.map((r: { id: string }) => r.id)).toEqual(["I_A"]);
  });

  it("state=all&project=2&q=%23%2012 → filter echo, q cắt khoảng trắng", async () => {
    await post("/reset");
    const body = await (await app.request("/api/issues?state=all&project=2&q=%23%2012")).json();
    expect(body.filter).toEqual({ state: "all", project: 2, q: "# 12", view: "all" });
    expect(body).toMatchObject({ project: null, issues: [], total: 0 });
    expect((await (await app.request("/api/issues?q=%20%2012%20")).json()).filter.q).toBe("12");
  });

  it("state sai, view sai (107), project không hợp lệ, q > 200 ký tự → 400 invalid_input; q = 200 vẫn nhận", async () => {
    for (const q of ["state=xyz", "view=mine", "project=0", "project=abc", "project=1.5", `q=${"a".repeat(201)}`]) {
      const res = await app.request(`/api/issues?${q}`);
      expect(res.status, q).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_input" });
    }
    expect((await app.request(`/api/issues?q=${"a".repeat(200)}`)).status).toBe(200);
  });
});

describe("011 AC-10 POST /api/issues/:id/translate-now", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const postNow = (id: string, init: RequestInit = { headers: JSON_HEADERS, body: "{}" }) =>
    app.request(`/api/issues/${encodeURIComponent(id)}/translate-now`, { method: "POST", ...init });
  /** Issue đã tải nội dung nhưng chưa dịch: BASELINE, B có comment cũ, rồi comment mới → title/body/C0 lưu im lặng. */
  async function seedSilent() {
    await post("/reset");
    const b = (comments: unknown[], updatedAt: string) => snap("I_B", { number: 20, title: "古い課題", body: "古い説明", updatedAt, comments });
    const c0 = { nodeId: "C_0", author: "tanaka", body: "古いコメント", createdAt: "2026-11-20T09:00:00Z", updatedAt: "2026-11-20T09:00:00Z" };
    const c2 = { nodeId: "C_2", author: "tanaka", body: "新しいコメント", createdAt: "2026-11-21T09:00:00Z", updatedAt: "2026-11-21T09:00:00Z" };
    await post("/github/issues", [b([c0], "2026-11-20T10:00:00Z"), snap("I_M", { number: 21, updatedAt: "2026-11-20T10:00:00Z" })]);
    await post("/poll");
    await post("/github/issues", [b([c0, c2], "2026-11-21T10:00:00Z"), snap("I_M", { number: 21, updatedAt: "2026-11-20T10:00:00Z" })]);
    await post("/poll");
    await post("/translate");
  }

  it("200 {queued: n}, lần hai {queued: 0}; GET có translateNow.count", async () => {
    await seedSilent();
    expect((await (await app.request("/api/issues/I_B")).json()).translateNow).toEqual({ count: 3, requesterKeyProblem: null });
    const res = await postNow("I_B");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ queued: 3 });
    expect((await (await app.request("/api/issues/I_B")).json()).translateNow).toEqual({ count: 0, requesterKeyProblem: null });
    expect(await (await postNow("I_B")).json()).toEqual({ queued: 0 });
    expect(deps.harness!.storage.raw.prepare("SELECT count(*) n FROM job_content").get()).toEqual({ n: 3 });
  });

  it("id không có → 404; issue chỉ có mốc → 200 {queued: 0}, count 0", async () => {
    await seedSilent();
    const missing = await postNow("khong-co");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "issue_not_found" });
    expect(await (await postNow("I_M")).json()).toEqual({ queued: 0 });
    expect((await (await app.request("/api/issues/I_M")).json()).translateNow).toEqual({ count: 0, requesterKeyProblem: null });
  });

  it("thiếu Content-Type hoặc form → 415 unsupported_media_type, không ghi job", async () => {
    await seedSilent();
    for (const init of [{ body: "{}" }, { headers: { "content-type": "application/x-www-form-urlencoded" }, body: "a=b" }]) {
      const res = await postNow("I_B", init);
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported_media_type" });
    }
    expect(deps.harness!.storage.raw.prepare("SELECT count(*) n FROM job").get()).toEqual({ n: 0 });
  });
});

describe("011 AC-25 POST /api/issues/open-by-url", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const open = (url: unknown, init?: RequestInit) =>
    app.request("/api/issues/open-by-url", { method: "POST", ...(init ?? { headers: JSON_HEADERS, body: JSON.stringify({ url }) }) });
  const E = snap("I_E", { number: 21, repo: "acme/web", title: "古い課題E", url: "https://ghes.example/acme/web/issues/21" });

  async function seedMarkOnly() {
    await post("/reset");
    await post("/github/issues", [E]);
    await post("/poll");
  }

  it("200 {issueId}; sau đó trang có nội dung và dịch được", async () => {
    await seedMarkOnly();
    const res = await open("https://ghes.example/acme/web/issues/21");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ issueId: "I_E" });
    const page = await (await app.request("/api/issues/I_E")).json();
    expect(page.translateNow).toEqual({ count: 2, requesterKeyProblem: null });
  });

  it("400 invalid_url / wrong_host / not_issue_url", async () => {
    await seedMarkOnly();
    for (const [url, error] of [["abc", "invalid_url"], ["https://github.com/acme/web/issues/1", "wrong_host"], ["https://ghes.example/acme/web/pull/21", "not_issue_url"]] as const) {
      const res = await open(url);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error });
    }
  });

  it("400 invalid_input khi body không có url dạng chuỗi hoặc không phải JSON", async () => {
    for (const init of [{ headers: JSON_HEADERS, body: "{}" }, { headers: JSON_HEADERS, body: JSON.stringify({ url: 5 }) }, { headers: JSON_HEADERS, body: "not json" }]) {
      const res = await open(null, init);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_input" });
    }
  });

  it("404 issue_not_found, 409 issue_not_on_board, 502 github_failed + reason", async () => {
    await seedMarkOnly();
    const missing = await open("https://ghes.example/acme/web/issues/999");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "issue_not_found" });
    await post("/github/issues", [E, { ...snap("I_X", { number: 30 }), onBoard: false }]);
    const off = await open("https://ghes.example/acme/web/issues/30");
    expect(off.status).toBe(409);
    expect(await off.json()).toEqual({ error: "issue_not_on_board" });
    expect((await app.request("/api/issues/I_X")).status).toBe(404);
    await post("/github/failures", { count: 1, reason: "not_authenticated" });
    const failed = await open("https://ghes.example/acme/web/issues/21");
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: "github_failed", reason: "not_authenticated" });
    expect((await open("https://ghes.example/acme/web/issues/21")).status).toBe(200);
  });

  it("415 khi thiếu Content-Type JSON, không gọi GitHub", async () => {
    await seedMarkOnly();
    for (const init of [{ body: JSON.stringify({ url: "https://ghes.example/acme/web/issues/21" }) }, { headers: { "content-type": "application/x-www-form-urlencoded" }, body: "url=x" }]) {
      const res = await open(null, init);
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported_media_type" });
    }
    expect((await app.request("/api/issues/I_E")).status).toBe(200);
    expect((await (await app.request("/api/issues/I_E")).json()).translateNow).toEqual({ count: 0, requesterKeyProblem: null });
  });
});

describe("023 AC-8 POST /api/issues/:id/load", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const load = (id: string, init?: RequestInit) => app.request(`/api/issues/${id}/load`, { method: "POST", ...(init ?? { headers: JSON_HEADERS, body: "{}" }) });
  const E = snap("I_E", { number: 21, repo: "acme/web", title: "古い課題E", url: "https://ghes.example/acme/web/issues/21" });

  async function seedMarkOnly() {
    await post("/reset");
    await post("/github/issues", [E]);
    await post("/poll");
  }

  it("200 {issueId}; 404 issue_not_found; 404 issue_unavailable; 502 github_failed + reason", async () => {
    await seedMarkOnly();
    const ok = await load("I_E");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ issueId: "I_E" });
    expect((await (await app.request("/api/issues/I_E")).json()).translateNow).toEqual({ count: 2, requesterKeyProblem: null });

    const none = await load("khong-co");
    expect(none.status).toBe(404);
    expect(await none.json()).toEqual({ error: "issue_not_found" });

    await seedMarkOnly();
    await post("/github/issues", []);
    const gone = await load("I_E");
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ error: "issue_unavailable" });

    await post("/github/failures", { count: 1, reason: "network" });
    const failed = await load("I_E");
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: "github_failed", reason: "network" });
  });

  it("415 khi thiếu Content-Type JSON, không gọi GitHub", async () => {
    await seedMarkOnly();
    for (const init of [{ body: "{}" }, { headers: { "content-type": "application/x-www-form-urlencoded" }, body: "a=b" }]) {
      const res = await load("I_E", init);
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported_media_type" });
    }
    expect((await (await app.request("/api/issues/I_E")).json()).translateNow).toEqual({ count: 0, requesterKeyProblem: null });
  });
});

describe("023 AC-6 GET /api/backlog", () => {
  it("200 đúng hình; state closed; mặc định open", async () => {
    await post("/reset");
    await post("/github/issues", [snap("I_E", { number: 5, title: "古い課題E", updatedAt: "2026-12-01T01:00:00Z" })]);
    await post("/poll");
    const res = await app.request("/api/backlog?project=1&state=open");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      projects: [{ seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, scan: { state: "on", pausedAt: null } }],
      project: { seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, scan: { state: "on", pausedAt: null }, lastPolledAt: expect.any(String), addedByMe: false },
      state: "open",
      counts: { open: 1, closed: 0 },
      total: 1,
      rows: [{
        id: "I_E", repo: "acme/web", number: 5, url: "https://ghes.example/acme/web/issues/12", titleSource: "古い課題E", titleTranslation: null,
        updatedAt: "2026-12-01T01:00:00Z", closedOnBoard: false, contentsLoaded: false, listening: true, status: null, assignees: [], labels: [],
      }],
      filter: { q: null, statuses: [], labels: [], unassigned: false, view: null },
      statusOptions: [],
      claimableStatuses: [],
      labelOptions: [],
      savedFilter: null,
    });
    const closed = await (await app.request("/api/backlog?project=1&state=closed")).json();
    expect(closed).toMatchObject({ state: "closed", total: 0, rows: [], counts: { open: 1, closed: 0 } });
    expect(await (await app.request("/api/backlog")).json()).toMatchObject({ state: "open", project: { seq: 1 }, total: 1 });
    expect((await (await app.request("/api/backlog?project=9")).json()).project).toBeNull();
  });

  it("project=0, project=abc, state=xyz → 400 invalid_input", async () => {
    for (const q of ["project=0", "project=abc", "project=-1", "state=xyz", "project=1.5", `q=${"a".repeat(201)}`, "assignee=ai", "view=khac", "status=", `status=${"s".repeat(101)}`]) {
      const res = await app.request(`/api/backlog?${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_input" });
    }
  });
});

describe("010 AC-4 GET /api/backlog?q=", () => {
  it("q lọc theo số/title thẻ, filter.q echo; q > 200 ký tự → 400", async () => {
    await post("/reset");
    await post("/github/issues", [snap("I_E", { number: 5, title: "古い課題E", updatedAt: "2026-12-01T01:00:00Z" })]);
    await post("/poll");
    const hit = await (await app.request("/api/backlog?project=1&q=%23%205")).json();
    expect(hit).toMatchObject({ total: 0, filter: { q: "# 5" } });
    const num = await (await app.request("/api/backlog?project=1&q=%235")).json();
    expect(num).toMatchObject({ total: 1, filter: { q: "#5" } });
    expect(num.rows.map((r: { id: string }) => r.id)).toEqual(["I_E"]);
    expect((await (await app.request(`/api/backlog?project=1&q=${encodeURIComponent("古い")}`)).json()).total).toBe(1);
    const bad = await app.request(`/api/backlog?q=${"a".repeat(201)}`);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "invalid_input" });
  });
});

describe("009 AC-23 /api/status*", () => {
  const json = { "content-type": "application/json" };
  const claudeFake = () => deps.harness!.claudeCliProbe;

  it("GET /api/status và /summary không kích hoạt kiểm, trả đúng hình dạng (fake)", async () => {
    await post("/reset");
    const res = await app.request("/api/status");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      environment: {
        state: "never",
        checkedAt: null,
        ghHost: "ghes.example",
        github: null,
        claudeCli: null,
        claudeCliConfigPath: "/fake/config/claude-cli.local.json",
        aiProvider: "claude-cli", // 072
        aiApi: null,
        aiCheckedProvider: null,
      },
      poll: { intervalMin: 5, last: null, lastSuccessAt: null, overdue: false, configured: true, projects: [{ seq: 1, title: "Fake Project", owner: "fake", ownerType: "org", number: 1, last: null, scan: { state: "on", pausedAt: null } }] },
      queue: { queued: 0, running: 0, failed: 0, failedByReason: {} },
      lastEngineRun: null,
      problems: [],
      logFile: null,
      build: { version: "dev", commit: null },
      push: { connections: 0, requestsPerSecond: expect.any(Number) },
      backup: null, // 156
    });
    expect(await (await app.request("/api/status/summary")).json()).toEqual({ problems: [] });
    expect(claudeFake().calls).toBe(0);
    expect(deps.environmentChecks.current().state).toBe("never");
  });

  it("052 AC-12: GET /api/status trả push { connections, requestsPerSecond } từ trạm đẩy và đồng hồ request", async () => {
    await post("/reset");
    const open = deps.pushHub.open({ userId: 1, username: "u", role: "admin", access: { kind: "full" }, sessionTokenHash: "h" }, { write: () => {}, close: () => {} });
    for (let i = 0; i < 6; i++) await app.request("/api/status/summary");
    const { push } = (await (await app.request("/api/status")).json()) as { push: { connections: number; requestsPerSecond: number } };
    expect(push.connections).toBe(1);
    expect(push.requestsPerSecond).toBeGreaterThan(0);
    expect(Number.isInteger(push.connections)).toBe(true);
    if (open.ok) open.close();
  });

  it("020a AC-5: GET /api/status trả build; POST /__test__/build-info đặt, null/rỗng và /reset về dev, sai dạng → 400", async () => {
    await post("/reset");
    const build = async () => ((await (await app.request("/api/status")).json()) as { build: unknown }).build;
    const set = (body: string) => app.request("/__test__/build-info", { method: "POST", headers: json, body });
    expect((await set('{"version":"20261203-101500","commit":null}')).status).toBe(200);
    expect(await build()).toEqual({ version: "20261203-101500", commit: null });
    expect((await set('{"version":"20261203-101500","commit":"abc1234def"}')).status).toBe(200);
    expect(await build()).toEqual({ version: "20261203-101500", commit: "abc1234def" });
    expect((await set("null")).status).toBe(200);
    expect(await build()).toEqual({ version: "dev", commit: null });
    await set('{"version":"unknown","commit":null}');
    expect((await set("")).status).toBe(200);
    expect(await build()).toEqual({ version: "dev", commit: null });
    expect((await set('{"version":""}')).status).toBe(400);
    expect((await set("{oops")).status).toBe(400);
    await set('{"version":"unknown","commit":null}');
    await post("/reset");
    expect(await build()).toEqual({ version: "dev", commit: null });
  });

  it("POST /api/status/checks chạy kiểm, trả khối environment state done; GET sau đó thấy kết quả", async () => {
    await post("/reset");
    const res = await app.request("/api/status/checks", { method: "POST", headers: json, body: "{}" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      state: "done",
      checkedAt: "2026-12-01T03:00:00.000Z",
      ghHost: "ghes.example",
      github: { status: "ok", login: "fake-user" },
      claudeCli: { status: "ok", version: "0.0.0-fake" },
      claudeCliConfigPath: "/fake/config/claude-cli.local.json",
      aiProvider: "claude-cli", // 072: provider mặc định, kiểm không gọi LiteLLM
      aiApi: null,
      aiCheckedProvider: "claude-cli",
    });
    expect(claudeFake().calls).toBe(1);
    expect(((await (await app.request("/api/status")).json()) as { environment: { state: string } }).environment.state).toBe("done");
  });

  it("POST thiếu Content-Type JSON → 415, kiểm không chạy", async () => {
    await post("/reset");
    for (const headers of [{}, { "content-type": "text/plain" }, { "content-type": "application/x-www-form-urlencoded" }]) {
      const res = await app.request("/api/status/checks", { method: "POST", headers, body: "a=b" });
      expect(res.status).toBe(415);
      expect(await res.json()).toEqual({ error: "unsupported_media_type" });
    }
    expect(claudeFake().calls).toBe(0);
  });

  it("problems của /api/status bằng /summary; kết hợp kiểm lỗi + poll FAIL", async () => {
    await post("/reset");
    await post("/github/failures", { count: 1, reason: "network" });
    await post("/poll"); // FAIL github:network
    await post("/claude-cli/probe", { status: "config_problem", code: "config_missing" });
    await app.request("/api/status/checks", { method: "POST", headers: json, body: "{}" });
    const full = (await (await app.request("/api/status")).json()) as { problems: string[]; poll: { last: { status: string; reason: string } } };
    const summary = (await (await app.request("/api/status/summary")).json()) as { problems: string[] };
    expect(full.poll.last).toMatchObject({ status: "FAIL", reason: "github:network" });
    expect(full.problems).toEqual(["claude_cli", "poll_failed"]);
    expect(summary.problems).toEqual(full.problems);
  });

  it("DTO không chứa stderr hay giá trị env", async () => {
    await post("/reset");
    await app.request("/api/status/checks", { method: "POST", headers: json, body: "{}" });
    const text = await (await app.request("/api/status")).text();
    expect(text).not.toMatch(/stderr|"env"/);
  });

  it("nhánh thật: POST in dòng [check]; GET không spawn", async () => {
    const lines: string[] = [];
    const { buildDeps: build } = await import("../composition-root.ts");
    const { openAppStorage } = await import("../shared/infrastructure/sqlite/app-storage.ts");
    const storage = openAppStorage({ path: ":memory:" });
    const real = build(undefined, {
      config: { pollIntervalMin: 7, claudeCliConfig: "/khong/co/claude.json", projects: [{ owner: "o", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] }], translationQueue: { maxAttempts: 3, retryBaseDelaySec: 60, retryMaxDelaySec: 600 } } as never,
      storage,
      masterKeys: new InMemoryMasterKeyStore(), // 067: khoá chủ tiêm vào (không có dataDir thật)
      log: (l) => void (l.startsWith("[whats-new] ") || lines.push(l)), // dòng [whats-new] kiểm ở composition-root.whats-new.wiring.test.ts (125)
      logFile: "/data/logs/app.log",
      ghHost: "ghes.example",
      gh: { command: "lenh-khong-ton-tai-gh" },
      notifier: { notify: async () => ({ ok: true }) } as never,
    });
    const admin = await real.identity.setUp.setUp("octo-cat", "mat-khau-admin-1");
    const realApp = withSessionCookie(createApp(real), real.identity.cookieName, admin.ok ? admin.sessionToken : "");
    const view = (await (await realApp.request("/api/status")).json()) as { environment: { state: string; claudeCliConfigPath: string }; poll: { intervalMin: number }; logFile: unknown };
    expect(view.environment).toMatchObject({ state: "never", claudeCliConfigPath: "/khong/co/claude.json" });
    expect(view.poll.intervalMin).toBe(7);
    expect(view.logFile).toBe("/data/logs/app.log");
    expect(lines).toEqual(["[projects] SYNC active=1 added=1 updated=0 removed=0", "[ai-secrets] STATE baseUrl=not_set appKey=not_set"]); // chỉ dòng đồng bộ và STATE lúc dựng, GET không in gì thêm
    const res = await realApp.request("/api/status/checks", { method: "POST", headers: json, body: "{}" });
    expect(await res.json()).toMatchObject({ state: "done", github: { status: "fail", reason: "gh_not_found" }, claudeCli: { status: "config_problem", code: "config_missing" } });
    expect(lines.slice(2)).toEqual(["[check] gh=FAIL:gh_not_found claude=FAIL:config_missing provider=claude-cli"]);
    storage.close();
  });
});

describe("006b AC-A16 API đã đọc / chưa đọc", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const send = (path: string, body: unknown = {}, headers: Record<string, string> = JSON_HEADERS) =>
    app.request(path, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
  const getJson = async (path: string) => (await app.request(path)).json();

  it("chuông: count, items (title Việt, tên project, at), asOf; chưa đọc sau khi dịch", async () => {
    await seedTranslated("I_A");
    const view = await getJson("/api/unread");
    expect(view.count).toBe(1);
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toMatchObject({ id: "I_A", repo: "acme/web", number: 12, titleSource: "題名", titleTranslation: { text: "[vi] 題名", stale: false } });
    expect(typeof view.items[0].at).toBe("string");
    expect(typeof view.asOf).toBe("string");
    expect((await getJson("/api/issues/I_A")).read).toEqual({ unread: true, lastTranslatedAt: view.items[0].at });
  });

  it("GET không đổi read state (gọi nhiều lần)", async () => {
    await seedTranslated("I_A");
    for (let i = 0; i < 3; i++) {
      await app.request("/api/unread");
      await app.request("/api/issues");
      await app.request("/api/issues/I_A");
    }
    expect(deps.queries.unread.get({ viewer: "user:1", scope: { kind: "all" } }).count).toBe(1); // admin mặc định fake-user
  });

  it("read: 404 issue_not_found, 409 issue_not_loaded, 400 invalid_input, 415 thiếu Content-Type", async () => {
    await seedTranslated("I_A");
    let res = await send("/api/issues/khong-co/read", { upTo: null });
    expect([res.status, await res.json()]).toEqual([404, { error: "issue_not_found" }]);
    for (const bad of [{ upTo: "hôm qua" }, { upTo: 5 }, {}, "khong-phai-json"]) {
      res = await send("/api/issues/I_A/read", bad);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    res = await send("/api/issues/I_A/read", { upTo: null }, {});
    expect(res.status).toBe(415);
    expect((await getJson("/api/issues/I_A")).read.unread).toBe(true);
    // issue chỉ có mốc: BASELINE có I_E, chưa lấy chi tiết
    await post("/reset");
    await post("/github/issues", [snap("I_E", { number: 30 })]);
    await post("/poll"); // BASELINE: I_E chỉ có mốc
    expect(await getJson("/api/issues/I_E").then((v) => v.issue.contentsLoaded)).toBe(false);
    for (const path of ["/api/issues/I_E/read", "/api/issues/I_E/unread"]) {
      res = await send(path, { upTo: null });
      expect([res.status, await res.json()]).toEqual([409, { error: "issue_not_loaded" }]);
    }
  });

  it("read / unread / mark-all-read hoạt động; upTo cũ hơn bản dịch thì giữ chưa đọc", async () => {
    await seedTranslated("I_A");
    const { read } = await getJson("/api/issues/I_A");
    const older = new Date(Date.parse(read.lastTranslatedAt) - 1000).toISOString();
    expect(await (await send("/api/issues/I_A/read", { upTo: older })).json()).toEqual({ unread: true });
    expect(await (await send("/api/unread/mark-all-read", { upTo: older })).json()).toEqual({ marked: 0 });
    expect(await (await send("/api/issues/I_A/read", { upTo: read.lastTranslatedAt })).json()).toEqual({ unread: false });
    expect((await getJson("/api/unread")).count).toBe(0);
    expect(await (await send("/api/issues/I_A/unread")).json()).toEqual({ unread: true });
    expect((await getJson("/api/unread")).count).toBe(1);
    const { asOf } = await getJson("/api/unread");
    expect(await (await send("/api/unread/mark-all-read", { upTo: asOf })).json()).toEqual({ marked: 1 });
    expect((await getJson("/api/unread")).count).toBe(0);
    expect((await send("/api/unread/mark-all-read", { upTo: "x" })).status).toBe(400);
    expect((await send("/api/unread/mark-all-read", { upTo: asOf }, {})).status).toBe(415);
    expect((await send("/api/issues/I_A/unread", {}, {})).status).toBe(415);
  });
});

describe("006b AC-B17 API hàng đợi", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const send = (path: string, body: unknown = {}, headers: Record<string, string> = JSON_HEADERS) =>
    app.request(path, { method: "POST", headers, body: JSON.stringify(body) });
  const getJson = async (path: string) => (await app.request(path)).json();
  /** BASELINE rỗng, rồi nạp issue mới (job chờ, chưa dịch). */
  async function seedQueued(...nodeIds: string[]) {
    await post("/reset");
    await post("/github/issues", []);
    await post("/poll");
    await post("/github/issues", nodeIds.map((id, i) => snap(id, { number: 12 + i })));
    await post("/poll");
  }

  it("GET /api/queue: rỗng; job chờ; paused; không đổi dữ liệu", async () => {
    await post("/reset");
    expect(await getJson("/api/queue")).toEqual({ paused: false, running: [], waiting: [], failed: [], held: 0 });
    await seedQueued("I_A");
    for (let i = 0; i < 3; i++) await app.request("/api/queue");
    const view = await getJson("/api/queue");
    expect(view.waiting).toHaveLength(1);
    expect(view.waiting[0]).toMatchObject({ issueId: "I_A", state: "waiting", repo: "acme/web", number: 12, titleSource: "題名", reason: "new_issue", itemCount: 2, maxAttempts: 3 });
    expect(deps.queries.queue.get().waiting).toHaveLength(1);
  });

  it("cancel-translation: 404 issue không có; huỷ job chờ rồi gọi lại → 0/0; issue thành không theo dõi", async () => {
    await seedQueued("I_A");
    let res = await send("/api/issues/khong-co/cancel-translation");
    expect([res.status, await res.json()]).toEqual([404, { error: "issue_not_found" }]);
    expect(await (await send("/api/issues/I_A/cancel-translation")).json()).toEqual({ cancelledQueued: 1, cancelledRunning: 0 });
    expect(await (await send("/api/issues/I_A/cancel-translation")).json()).toEqual({ cancelledQueued: 0, cancelledRunning: 0 });
    expect((await getJson("/api/queue")).waiting).toEqual([]);
    expect((await getJson("/api/issues/I_A")).issue.listening).toBe(false);
    res = await send("/api/issues/I_A/relisten");
    expect([res.status, await res.json()]).toEqual([200, { listening: true }]);
    expect((await getJson("/api/issues/I_A")).issue.listening).toBe(true);
    res = await send("/api/issues/khong-co/relisten");
    expect([res.status, await res.json()]).toEqual([404, { error: "issue_not_found" }]);
  });

  it("retry: job lỗi → chờ; 404 không có; 409 không phải lỗi; 400 id sai", async () => {
    await seedQueued("I_A");
    await post("/translator/failures", { count: 1, reason: "input_too_large" });
    await post("/translate");
    const { failed } = await getJson("/api/queue");
    expect(failed).toHaveLength(1);
    const jobId = failed[0].jobId;
    expect((await send("/api/queue/jobs/999/retry")).status).toBe(404);
    expect((await send("/api/queue/jobs/abc/retry")).status).toBe(400);
    expect(await (await send(`/api/queue/jobs/${jobId}/retry`)).json()).toEqual({ retried: true });
    const view = await getJson("/api/queue");
    expect([view.failed.length, view.waiting.length]).toEqual([0, 1]);
    const res = await send(`/api/queue/jobs/${jobId}/retry`);
    expect([res.status, await res.json()]).toEqual([409, { error: "job_not_failed" }]);
  });

  it("pause / resume (idempotent) đổi paused; worker không lấy job khi tạm dừng", async () => {
    await seedQueued("I_A");
    expect(await (await send("/api/queue/pause")).json()).toEqual({ paused: true });
    expect(await (await send("/api/queue/pause")).json()).toEqual({ paused: true });
    expect((await getJson("/api/queue")).paused).toBe(true);
    expect((await getJson("/api/issues/I_A")).queue).toEqual({ paused: true, waiting: true });
    expect(await (await post("/translate")).json()).toMatchObject({ ok: 0, remaining: 1 });
    expect(await (await send("/api/queue/resume")).json()).toEqual({ paused: false });
    expect((await getJson("/api/queue")).paused).toBe(false);
    expect(await (await post("/translate")).json()).toMatchObject({ ok: 1, remaining: 0 });
  });

  it("thiếu Content-Type json → 415 cho mọi route ghi mới, không đổi dữ liệu", async () => {
    await seedQueued("I_A");
    for (const path of ["/api/issues/I_A/cancel-translation", "/api/issues/I_A/relisten", "/api/queue/jobs/1/retry", "/api/queue/pause", "/api/queue/resume"]) {
      const res = await send(path, {}, {});
      expect([path, res.status]).toEqual([path, 415]);
    }
    const view = await getJson("/api/queue");
    expect([view.paused, view.waiting.length]).toEqual([false, 1]);
  });
});

describe("022 AC-7 GET /api/onboarding", () => {
  it("fake: có project theo mặc định, đổi qua /__test__/project, configFile cố định, reset khôi phục", async () => {
    await post("/reset");
    const res = await app.request("/api/onboarding");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hasProject: true, configFile: "/fake/data/config.json" });
    await post("/project", { configured: false });
    expect(await (await app.request("/api/onboarding")).json()).toEqual({ hasProject: false, configFile: "/fake/data/config.json" });
    await post("/reset");
    expect(await (await app.request("/api/onboarding")).json()).toMatchObject({ hasProject: true });
  });
});

describe("013b AC-10 POST /api/projects/inspect và /api/projects", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const P2_URL = "https://ghes.example/orgs/fake/projects/2";
  const call = (path: string, body: unknown, init?: RequestInit) =>
    app.request(path, { method: "POST", ...(init ?? { headers: JSON_HEADERS, body: JSON.stringify(body) }) });
  const inspect = (url: unknown, init?: RequestInit) => call("/api/projects/inspect", { url }, init);
  const add = (body: unknown, init?: RequestInit) => call("/api/projects", body, init);
  const seedP2 = () =>
    post("/github/board", {
      project: { owner: "fake", number: 2 },
      title: "Bảng thứ hai",
      issues: [snap("I_OLD", { number: 30 })],
      statusOptions: ["未着手", "対応中", "完了"],
    });
  const tracked = () => deps.queries.onboarding.get().hasProject;

  it("inspect 200: project, itemCount, mẫu, field, gợi ý; không ghi DB", async () => {
    await seedP2();
    const res = await inspect(P2_URL);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      project: { owner: "fake", ownerType: "org", number: 2, title: "Bảng thứ hai" },
      itemCount: 1,
      sample: { items: 1, repos: [{ repo: "acme/web", issues: 1 }], inaccessible: 0 },
      fields: [{ name: "Status", options: ["未着手", "対応中", "完了"] }],
      suggestion: { statusField: "Status", closedStatuses: ["完了"] },
    });
    expect(deps.harness!.projects.list().map((p) => p.number)).toEqual([1]);
  });

  it("inspect lỗi: 400 mã URL, 409 already_tracked, 404 project_not_found, 502 github_failed + reason", async () => {
    await seedP2();
    const cases: Array<[string, number, unknown]> = [
      ["https://github.com/orgs/fake/projects/2", 400, { error: "wrong_host" }],
      ["https://ghes.example/acme/web/issues/1", 400, { error: "not_project_url" }],
      ["abc", 400, { error: "invalid_url" }],
      ["https://ghes.example/orgs/FAKE/projects/1", 409, { error: "already_tracked", seq: 1, source: "config" }],
      ["https://ghes.example/orgs/fake/projects/9", 404, { error: "project_not_found" }],
    ];
    for (const [url, status, body] of cases) {
      const res = await inspect(url);
      expect([url, res.status, await res.json()]).toEqual([url, status, body]);
    }
    await post("/github/failures", { count: 1, reason: "network" });
    const res = await inspect(P2_URL);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "github_failed", reason: "network" });
  });

  it("add 200 {seq, reactivated}; trùng 409; đã bỏ được theo dõi lại reactivated true; lỗi 400", async () => {
    const res = await add({ url: P2_URL, statusField: "Status", closedStatuses: ["完了"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ seq: 2, reactivated: false });
    expect(deps.harness!.projects.list().map((p) => [p.seq, p.closedStatuses])).toEqual([[1, []], [2, ["完了"]]]);
    const dup = await add({ url: P2_URL, statusField: null, closedStatuses: [] });
    expect(dup.status).toBe(409);
    expect(await dup.json()).toEqual({ error: "already_tracked", seq: 2, source: "app" });
    for (const [body, error] of [
      [{ url: P2_URL.replace("2", "3"), statusField: null, closedStatuses: ["Done"] }, "closed_without_field"],
      [{ url: "https://github.com/orgs/a/projects/1", statusField: null, closedStatuses: [] }, "wrong_host"],
      [{ url: "https://ghes.example/orgs/a/projects", statusField: null, closedStatuses: [] }, "not_project_url"],
      [{ url: "abc", statusField: null, closedStatuses: [] }, "invalid_url"],
    ] as const) {
      const bad = await add(body);
      expect([bad.status, await bad.json()]).toEqual([400, { error }]);
    }
    // project config đã bỏ rồi thêm lại: theo dõi lại, seq giữ
    deps.harness!.projects.sync([]);
    const again = await add({ url: "https://ghes.example/orgs/fake/projects/1", statusField: null, closedStatuses: [] });
    expect(await again.json()).toEqual({ seq: 1, reactivated: true });
  });

  it("thiếu Content-Type: application/json -> 415, handler không chạy", async () => {
    const before = deps.harness!.projects.list().length;
    for (const headers of [{}, { "content-type": "text/plain" }]) {
      const a = await add(null, { headers, body: JSON.stringify({ url: P2_URL, statusField: null, closedStatuses: [] }) });
      expect(a.status).toBe(415);
      expect(await a.json()).toEqual({ error: "unsupported_media_type" });
      expect((await inspect(null, { headers, body: JSON.stringify({ url: P2_URL }) })).status).toBe(415);
    }
    expect(deps.harness!.projects.list()).toHaveLength(before);
  });

  it("body sai dạng -> 400 invalid_input", async () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => `o${i}`);
    for (const body of [{ url: 123 }, { url: "" }, {}]) {
      const res = await inspect(null, { headers: JSON_HEADERS, body: JSON.stringify(body) });
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    expect((await inspect(null, { headers: JSON_HEADERS, body: "not json" })).status).toBe(400);
    for (const body of [
      { url: P2_URL, statusField: "Status", closedStatuses: tooMany },
      { url: P2_URL, statusField: "", closedStatuses: [] },
      { url: P2_URL, statusField: null },
      { url: P2_URL, statusField: "S", closedStatuses: [""] },
      { statusField: null, closedStatuses: [] },
    ]) {
      const res = await add(body);
      expect([res.status, await res.json()]).toEqual([400, { error: "invalid_input" }]);
    }
    expect(deps.harness!.projects.list()).toHaveLength(1);
  });

  it("GET /api/onboarding sau khi add lúc chưa có project -> hasProject true", async () => {
    await post("/project", { configured: false });
    expect(tracked()).toBe(false);
    expect((await add({ url: P2_URL, statusField: null, closedStatuses: [] })).status).toBe(200);
    expect(await (await app.request("/api/onboarding")).json()).toMatchObject({ hasProject: true });
  });
});

describe("048 AC-6 PUT /api/viewing-project", () => {
  const JSON_HEADERS = { "content-type": "application/json" };
  const put = (body: string, headers: Record<string, string> = JSON_HEADERS) => app.request("/api/viewing-project", { method: "PUT", headers, body });
  const twoProjects = async () => {
    await post("/reset");
    await post("/projects", { projects: [
      { owner: "fake", ownerType: "org", number: 1 },
      { owner: "fake", ownerType: "org", number: 2 },
    ] });
  };

  it("200 trả project; GET /api/issues và /api/backlog sau đó theo project 2; reset xoá lựa chọn", async () => {
    await twoProjects();
    const res = await put('{"project":2}');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ project: { seq: 2, owner: "fake", ownerType: "org", number: 2 } });
    expect((await (await app.request("/api/issues")).json()).project.seq).toBe(2);
    expect((await (await app.request("/api/backlog")).json()).project.seq).toBe(2);
    await post("/reset");
    expect((await (await app.request("/api/issues")).json()).project.seq).toBe(1);
  });

  it("GET /api/viewing-project (AC-23): project hiệu lực + projects; đổi theo PUT; GET không ghi", async () => {
    await twoProjects();
    const get = async () => (await app.request("/api/viewing-project")).json();
    expect(await get()).toMatchObject({ project: { seq: 1 }, projects: [{ seq: 1 }, { seq: 2 }] });
    await put('{"project":2}');
    expect((await get()).project.seq).toBe(2);
    await post("/reset");
    expect((await get()).project.seq).toBe(1);
  });

  it("404 project_not_found; 400 invalid_input; 415 thiếu content-type", async () => {
    await twoProjects();
    const nf = await put('{"project":9}');
    expect(nf.status).toBe(404);
    expect(await nf.json()).toEqual({ error: "project_not_found" });
    for (const body of ['{"project":0}', '{"project":"abc"}', "{}", "khong-phai-json"]) {
      const res = await put(body);
      expect(res.status, body).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_input" });
    }
    expect((await put('{"project":2}', {})).status).toBe(415);
  });
});

describe("052 AC-16 middleware đếm request", () => {
  it("đếm /api/* (kể cả 401), không đếm /api/events, /__test__/*, file tĩnh", async () => {
    const local = buildDeps("fake");
    let counted = 0;
    local.requestRateMeter = { record: () => void counted++, requestsPerSecond: () => 0 } as unknown as Deps["requestRateMeter"];
    const bare = createApp(local);
    await bare.request("/api/health");
    await bare.request("/api/issues"); // 401: vẫn đếm
    expect(counted).toBe(2);
    await bare.request("/api/events"); // 401 và không đếm
    await bare.request("/__test__/toasts");
    await bare.request("/index.html");
    await bare.request("/");
    expect(counted).toBe(2);
  });
});
