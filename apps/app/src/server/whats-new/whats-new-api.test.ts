import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDeps } from "../../composition-root.ts";
import type { CurrentUser } from "../../contexts/identity-access/application/current-user.ts";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import { GetMyUnseenWhatsNew, MarkWhatsNewSeen } from "../../contexts/whats-new/application/my-whats-new.ts";
import type { WhatsNewSourceResult } from "../../contexts/whats-new/application/whats-new-batch-source.port.ts";
import { WhatsNewCatalog } from "../../contexts/whats-new/application/whats-new-catalog.ts";
import type { WhatsNewBatch, WhatsNewEntry } from "../../contexts/whats-new/domain/whats-new.ts";
import { SqliteWhatsNewSeenRepository } from "../../contexts/whats-new/infrastructure/sqlite-whats-new-seen-repository.ts";
import { openAppStorage } from "../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { createApiRouter, type ApiGuard } from "../api-route.ts";
import { createApp } from "../app.ts";
import { DEFAULT_SESSION_TOKEN, withSessionCookie } from "../../test-harness/identity.ts";
import { setCurrentUser, setUserAccess } from "../identity/current-user.ts";
import { WHATS_NEW_TOOLS } from "../tool-catalog.ts";
import { registerWhatsNewApi, WHATS_NEW_SEEN_MAX_BODY_BYTES, WHATS_NEW_SEEN_MAX_IDS, whatsNewReaderOf } from "./whats-new-api.ts";

const FULL: UserAccess = { kind: "full" };
const granted = (...tools: Array<{ tool: string; projects?: string[] }>): UserAccess => ({
  kind: "granted",
  tools: tools.map((t) => ({ tool: t.tool, projects: t.tool === "translator" ? (t.projects ?? []) : null })),
});

describe("whatsNewReaderOf (125, D-4, AC-13)", () => {
  it("admin (full) → mọi tool Có gì mới; member granted translator (chưa board nào) → app + translator; member không quyền → app; không bao giờ có admin", () => {
    expect(whatsNewReaderOf({ userId: 1 }, FULL)).toEqual({ userId: 1, isAdmin: true, tools: [...WHATS_NEW_TOOLS] });
    expect(whatsNewReaderOf({ userId: 2 }, granted({ tool: "translator", projects: [] }))).toEqual({ userId: 2, isAdmin: false, tools: ["app", "translator"] });
    expect(whatsNewReaderOf({ userId: 3 }, granted())).toEqual({ userId: 3, isAdmin: false, tools: ["app"] });
    expect(whatsNewReaderOf({ userId: 4 }, granted({ tool: "worklog-assistant" }, { tool: "translator", projects: ["org:fake/1"] }))).toEqual({
      userId: 4,
      isAdmin: false,
      tools: ["app", "translator", "worklog-assistant"],
    });
    // Tool không phải tool Có gì mới (dữ liệu lạ) bị bỏ.
    expect(whatsNewReaderOf({ userId: 5 }, granted({ tool: "admin" }, { tool: "khong-co" })).tools).toEqual(["app"]);
    for (const access of [FULL, granted({ tool: "translator" }), granted()]) expect(whatsNewReaderOf({ userId: 9 }, access).tools).not.toContain("admin");
  });
});

const e = (tool: string, audience: "everyone" | "admin" = "everyone", label = tool): WhatsNewEntry => ({
  tool,
  audience,
  kind: "feature",
  text: `Thay đổi ${label}: giờ bạn dùng được một tiện ích mới.`,
});
const batch = (id: string, entries: readonly WhatsNewEntry[], publish = true): WhatsNewBatch => ({ id, date: id.slice(0, 10), publish, stories: ["125"], entries });

interface Caller {
  user: CurrentUser;
  access: UserAccess;
}
const caller = (userId: number, access: UserAccess): Caller => ({
  user: { userId, username: `u${userId}`, role: access.kind === "full" ? "admin" : "member", sessionTokenHash: `h${userId}`, mustChangePassword: false },
  access,
});
const ADMIN = caller(1, FULL);
const MEM_T = caller(2, granted({ tool: "translator" }));
const MEM_NONE = caller(3, granted());

let db: Database;
let source: WhatsNewSourceResult;
let catalog: WhatsNewCatalog;
let as: Caller | null;
let app: Hono;
const setBatches = (...batches: WhatsNewBatch[]) => {
  source = { batches, problems: [] };
  catalog.load();
};

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  source = { batches: [], problems: [] };
  catalog = new WhatsNewCatalog({ read: () => source });
  const accounts = { createdAtOf: (id: number) => ([1, 2, 3].includes(id) ? "2026-12-01T03:00:00.000Z" : null) };
  const seen = new SqliteWhatsNewSeenRepository(db);
  as = ADMIN;
  // Cổng giả: gắn người dùng + quyền như cổng phân quyền thật; không có người gọi → 401.
  const guard: ApiGuard = (c) => {
    if (!as) return c.json({ error: "unauthenticated" }, 401);
    setCurrentUser(c, as.user);
    setUserAccess(c, as.access);
    return null;
  };
  app = new Hono();
  const api = createApiRouter(app, { guard });
  registerWhatsNewApi(api, {
    getUnseen: new GetMyUnseenWhatsNew(catalog, accounts, seen),
    markSeen: new MarkWhatsNewSeen(catalog, accounts, seen, new SqliteUnitOfWork(db)),
  });
});

const get = () => app.request("/api/whats-new");
const put = (body: unknown, contentType = "application/json") =>
  app.request("/api/whats-new/seen", { method: "PUT", headers: { "content-type": contentType }, body: typeof body === "string" ? body : JSON.stringify(body) });
const ids = async () => ((await (await get()).json()) as { batches: Array<{ id: string }> }).batches.map((b) => b.id);

describe("GET /api/whats-new (125, D-6, AC-1..AC-3)", () => {
  it("200, no-store, chỉ { batches: [{ id, date, entries }] } đã lọc theo người gọi, mới nhất trên; không có đợt → { batches: [] }", async () => {
    let res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ batches: [] });

    setBatches(batch("2026-12-10-a", [e("app"), e("worklog-assistant")]), batch("2026-12-20-a", [e("translator"), e("app", "admin")]), batch("2026-12-15-skip", [e("app")], false));
    as = MEM_T;
    res = await get();
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      batches: [
        { id: "2026-12-20-a", date: "2026-12-20", entries: [e("translator")] },
        { id: "2026-12-10-a", date: "2026-12-10", entries: [e("app")] },
      ],
    });
    expect(text).not.toMatch(/stories|publish/);
    as = MEM_NONE;
    expect(await ids()).toEqual(["2026-12-10-a"]);
    as = ADMIN;
    expect(await ids()).toEqual(["2026-12-20-a", "2026-12-10-a"]);
  });
});

describe("PUT /api/whats-new/seen (125, D-6, D-7, AC-6..AC-8)", () => {
  beforeEach(() => setBatches(batch("2026-12-20-a", [e("app")]), batch("2026-12-20-t", [e("translator")]), batch("2026-12-20-w", [e("worklog-assistant")])));

  it("200 { ok: true }, no-store; ghi dấu của chính người gọi, chỉ đợt đang hiện; id trùng gộp; id không có bỏ qua", async () => {
    as = MEM_T;
    const res = await put({ batchIds: ["2026-12-20-t", "2026-12-20-t", "2026-12-20-w", "2026-12-25-khong-co"] });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });
    expect(await ids()).toEqual(["2026-12-20-a"]);
    as = caller(2, granted({ tool: "translator" }, { tool: "worklog-assistant" }));
    expect(await ids()).toEqual(["2026-12-20-w", "2026-12-20-a"]);
    as = ADMIN;
    expect(await ids()).toEqual(["2026-12-20-w", "2026-12-20-t", "2026-12-20-a"]);
  });

  it("thân sai → 400 invalid_input, no-store, không ghi dấu nào", async () => {
    as = MEM_NONE;
    const fiftyOne = ["2026-12-20-a", ...Array.from({ length: WHATS_NEW_SEEN_MAX_IDS }, (_, i) => `2026-12-20-x${i}`)];
    const bad: unknown[] = [
      '{"batchIds": ["2026-12-20-a"',
      "",
      "null",
      "[]",
      {},
      { batchIds: [] },
      { batchIds: fiftyOne },
      { batchIds: [1] },
      { batchIds: [null] },
      { batchIds: "2026-12-20-a" },
      { batchIds: ["khong-dung-dang"] },
      { batchIds: ["2026-12-20-A"] },
      { batchIds: ["2026-12-20-a "] },
      { batchIds: [`2026-12-20-${"a".repeat(60)}`] },
      { batchIds: ["2026-12-20-a"], userId: 2 },
      JSON.stringify({ batchIds: ["2026-12-20-a"] }) + " ".repeat(WHATS_NEW_SEEN_MAX_BODY_BYTES),
    ];
    for (const body of bad) {
      const res = await put(body);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid_input" });
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(await ids()).toEqual(["2026-12-20-a"]);
  });

  it("đúng 50 id hợp lệ được nhận; thiếu Content-Type JSON → 415, không ghi", async () => {
    as = MEM_NONE;
    const fifty = ["2026-12-20-a", ...Array.from({ length: WHATS_NEW_SEEN_MAX_IDS - 1 }, (_, i) => `2026-12-20-x${i}`)];
    expect((await put({ batchIds: fifty }, "text/plain")).status).toBe(415);
    expect(await ids()).toEqual(["2026-12-20-a"]);
    expect((await put({ batchIds: fifty })).status).toBe(200);
    expect(await ids()).toEqual([]);
  });

  it("chưa đăng nhập → 401 cả hai route (cổng)", async () => {
    as = null;
    expect((await get()).status).toBe(401);
    expect((await put({ batchIds: ["2026-12-20-a"] })).status).toBe(401);
  });

  it("lấy và đánh dấu không ghi dòng log nào (AC-10)", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    as = MEM_NONE;
    await get();
    await put({ batchIds: ["2026-12-20-a"] });
    await put({ batchIds: [] });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe("app thật (createApp + buildDeps fake): route có trong app (AC-8)", () => {
  it("không phiên → 401 cả hai route; admin mặc định → GET 200 { batches: [] }, PUT 200 { ok: true }", async () => {
    const deps = buildDeps("fake");
    const real = createApp(deps);
    const seen = (app: Hono) => app.request("/api/whats-new/seen", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchIds: ["2026-12-20-a"] }) });
    expect((await real.request("/api/whats-new")).status).toBe(401);
    expect((await seen(real)).status).toBe(401);
    const admin = withSessionCookie(createApp(deps), deps.identity.cookieName, DEFAULT_SESSION_TOKEN);
    const res = await admin.request("/api/whats-new");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ batches: [] });
    const put = await seen(admin);
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual({ ok: true });
    deps.storage.close();
  });
});
