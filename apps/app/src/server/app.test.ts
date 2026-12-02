import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import { createApp } from "./app.ts";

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
  app = createApp(deps);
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

describe("AC-21 CSP", () => {
  it("response của trang có script-src 'self' và object-src 'none' (kể cả khi web/dist chưa build)", async () => {
    const res = await app.request("/issues/I_A");
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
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
      closed: false, contentsLoaded: true, ghUpdatedAt: "2026-11-20T10:00:00Z",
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
      { id: "I_A", repo: "acme/web", number: 12, closed: false, ghUpdatedAt: "2026-11-20T10:00:00Z", titleSource: "題名", titleTranslation: { text: "[vi] 題名", stale: false } },
    ]);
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
    expect((await (await app.request("/api/issues/I_B")).json()).translateNow).toEqual({ count: 3 });
    const res = await postNow("I_B");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ queued: 3 });
    expect((await (await app.request("/api/issues/I_B")).json()).translateNow).toEqual({ count: 0 });
    expect(await (await postNow("I_B")).json()).toEqual({ queued: 0 });
    expect(deps.harness!.storage.raw.prepare("SELECT count(*) n FROM job_content").get()).toEqual({ n: 3 });
  });

  it("id không có → 404; issue chỉ có mốc → 200 {queued: 0}, count 0", async () => {
    await seedSilent();
    const missing = await postNow("khong-co");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "issue_not_found" });
    expect(await (await postNow("I_M")).json()).toEqual({ queued: 0 });
    expect((await (await app.request("/api/issues/I_M")).json()).translateNow).toEqual({ count: 0 });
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
