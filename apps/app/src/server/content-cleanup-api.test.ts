import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import type { CleanupPreview, ContentCleanupView } from "../tools/translator/queries/content-cleanup.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

// 230: trọn luồng dọn nội dung qua HTTP trên app fake.

const JSON_HEADERS = { "content-type": "application/json" };
let deps: Deps;
let app: ReturnType<typeof createApp>;

const send = (method: string, path: string, cookie: string | null, body?: unknown) =>
  app.request(path, { method, headers: { ...(body === undefined ? {} : JSON_HEADERS), ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const admin = () => `${deps.identity.cookieName}=${DEFAULT_SESSION_TOKEN}`;
const harness = async (path: string, body: unknown = {}, method = "POST") => {
  const res = await app.request(`/__test__${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
  expect([path, res.ok]).toEqual([path, true]);
  return (await res.json()) as any;
};
const read = async <T = any>(path: string, cookie = admin()): Promise<T> => (await (await send("GET", path, cookie)).json()) as T;
const put = async (body: unknown, cookie: string | null = admin()) => {
  const res = await send("PUT", "/api/issue-cleanup", cookie, body);
  return [res.status, await res.json()] as const;
};
const at = (iso: string) => deps.harness!.clock.set(iso);
const preview = (days = 30) => read<CleanupPreview>(`/api/issue-cleanup/preview?days=${days}`);
const comment = (nodeId: string, at: string) => ({ nodeId, author: "suzuki", body: "コメント", createdAt: at, updatedAt: at });
const issue = (nodeId: string, number: number, updatedAt: string, over: object = {}) => ({ nodeId, repo: "acme/web", number, url: `https://ghes.example/acme/web/issues/${number}`, title: `件名${nodeId}`, body: "本文", updatedAt, assignees: [], comments: [comment(`${nodeId}c`, "2026-10-01T04:00:00Z")], ...over });
async function member(username: string): Promise<string> {
  await harness("/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
  await harness("/identity/access", { username, tools: [{ tool: "translator", projects: ["org:fake/1"] }] }, "PUT");
  return `${deps.identity.cookieName}=${(await harness("/identity/sessions", { username })).token}`;
}

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  at("2026-10-01T03:00:00Z");
  await harness("/poll");
  at("2026-10-01T05:00:00Z");
  await harness("/github/issues", [issue("A", 1, "2026-10-01T04:00:00Z"), issue("B", 2, "2026-10-01T04:00:00Z"), issue("C", 3, "2026-10-01T04:00:00Z")]);
  await harness("/poll");
  await harness("/translate");
  at("2026-10-02T03:00:00Z");
  await harness("/github/issues", [issue("A", 1, "2026-10-02T02:00:00Z", { state: "CLOSED" }), issue("B", 2, "2026-10-02T02:00:00Z", { state: "CLOSED" }), issue("C", 3, "2026-10-01T04:00:00Z")]);
  await harness("/poll");
  at("2026-12-01T03:00:00Z");
  await harness("/poll");
});

describe("API dọn nội dung issue đã đóng (230)", () => {
  it("AC-11 chỉ admin; số ngày ngoài khoảng, thân sai thì 400", async () => {
    const an = await member("an");
    for (const path of ["/api/issue-cleanup", "/api/issue-cleanup/preview"]) expect([(await send("GET", path, an)).status, (await send("GET", path, null)).status]).toEqual([403, 401]);
    expect([(await put({ enabled: false }, an))[0], (await put({ enabled: false }, null))[0]]).toEqual([403, 401]);
    for (const days of ["13", "366", "abc", "30.5", "-30", ""]) expect([days, (await send("GET", `/api/issue-cleanup/preview?days=${days}`, admin())).status]).toEqual([days, 400]);
    for (const body of [{}, { enabled: true }, { enabled: true, afterDays: 13 }, { enabled: true, afterDays: 366 }, { enabled: true, afterDays: "30" }, { enabled: false, afterDays: 30 }, { enabled: true, afterDays: 30, force: true }])
      expect(await put(body)).toEqual([400, { error: "invalid_input" }]);
    expect((await read<ContentCleanupView>("/api/issue-cleanup")).rule).toBeNull();
  });

  it("AC-2 mặc định tắt; xem trước đủ danh sách, không xoá gì", async () => {
    expect(await read("/api/issue-cleanup")).toEqual({ rule: null, days: { min: 14, max: 365, suggested: 30 }, running: false, cleanedIssues: 0, lastRun: null });
    await send("PUT", "/api/issues/B/inbox-pin", admin(), { pinned: true });
    const view = await preview();
    const row = { id: "A", repo: "acme/web", number: 1, url: "https://ghes.example/acme/web/issues/1", title: "件名A", titleTranslation: expect.any(String), closedSince: "2026-10-02T03:00:00.000Z", bytes: expect.any(Number), askGitHub: false };
    expect(view).toEqual({ afterDays: 30, previewId: expect.any(String), issues: [row], bytes: view.issues[0]!.bytes, cache: { entries: expect.any(Number), bytes: expect.any(Number) }, kept: { pinned: 1, interested: 0, unread: 0, involved: 0, updated: 0, used: 0, translating: 0 } });
    expect(view.bytes).toBeGreaterThan(Buffer.byteLength("本文コメント"));
    // 231: mọi bản dịch tới lúc này đều làm hai tháng trước, gồm cả của B (đang Ghim) và C (còn mở).
    const stored = (await read("/api/admin/data")).kinds.find((k: any) => k.kind === "translation_cache");
    expect([view.cache.entries, view.cache.bytes, (await preview(365)).cache]).toEqual([5, expect.any(Number), { entries: 0, bytes: 0 }]);
    expect(stored.bytes).toBeGreaterThan(0);
    expect((await harness("/issue-cleanup")).run).toBeNull();
    expect((await read("/api/issues/A")).contents).toHaveLength(3);
  });

  it("AC-3, AC-4, AC-8, AC-9 bật, dọn, tải lại, mở lại", async () => {
    const an = await member("an");
    const contentBefore = (await read("/api/admin/data")).kinds;
    expect(await put({ enabled: true, afterDays: 30 })).toEqual([409, { error: "preview_required" }]);
    const { previewId, bytes, cache } = await preview();
    expect(await put({ enabled: true, afterDays: 31, previewId })).toEqual([409, { error: "preview_outdated" }]);
    const [status, view] = await put({ enabled: true, afterDays: 30, previewId });
    expect([status, view]).toMatchObject([200, { rule: { afterDays: 30, enabledAt: "2026-12-01T03:00:00.000Z", enabledBy: "fake-user", includesCache: true }, cleanedIssues: 0 }]);
    const { run } = await harness("/issue-cleanup");
    expect(run).toMatchObject({ cleaned: 2, bytes, cacheEntries: cache.entries, cacheBytes: cache.bytes, unconfirmed: 0, githubFailed: null });
    expect(await read("/api/issue-cleanup")).toMatchObject({ cleanedIssues: 2, lastRun: run });
    const sizeOf = (kinds: any[], kind: string) => kinds.find((k) => k.kind === kind).bytes;
    expect(sizeOf((await read("/api/admin/data")).kinds, "issue_content")).toBeLessThanOrEqual(sizeOf(contentBefore, "issue_content"));

    const cleaned = await read("/api/issues/A", an);
    expect(cleaned).toMatchObject({ issue: { closed: true, contentsLoaded: true, contentsCleanedAt: "2026-12-01T03:00:00.000Z", url: "https://ghes.example/acme/web/issues/1" }, contents: [{ kind: "title", translation: { stale: false } }], translateNow: { count: 0 } });
    const row = (await read("/api/issues?state=closed&q=%231", an)).issues[0];
    expect(row).toMatchObject({ id: "A", titleSource: "件名A", titleTranslation: { stale: false } });
    expect((await read("/api/issues/C", an)).issue.contentsCleanedAt).toBeNull();

    // Member tải lại: đủ nội dung, bản dịch thì phải bấm Dịch ngay; bộ đệm cũ đã dọn (231) nên lần này gọi AI.
    expect((await send("POST", "/api/issues/A/load", an, {})).status).toBe(200);
    const loaded = await read("/api/issues/A");
    expect([loaded.issue.contentsCleanedAt, loaded.contents.map((c: any) => [c.kind, c.translation !== null]), loaded.translateNow.count]).toEqual([null, [["title", true], ["body", false], ["comment", false]], 2]);
    const calls = (await read("/__test__/translator/engine-calls")).calls.length;
    await send("POST", "/api/issues/A/translate-now", admin(), {});
    await harness("/translate");
    expect([(await read("/api/issues/A")).contents.every((c: any) => c.translation), (await read("/__test__/translator/engine-calls")).calls.length]).toEqual([true, calls + 1]);

    // B mở lại: app tự lấy lại và dịch bù, không ai bị báo.
    const unread = async () => (await read("/api/unread", an)).count;
    const before = await unread();
    at("2026-12-01T06:00:00Z"); // sau mốc đọc của tài khoản vừa tạo, để bản dịch mới nào cũng có thể thành chưa đọc
    await harness("/github/issues", [issue("A", 1, "2026-10-02T02:00:00Z", { state: "CLOSED" }), issue("B", 2, "2026-12-01T06:00:00Z"), issue("C", 3, "2026-10-01T04:00:00Z")]);
    await harness("/poll");
    await harness("/translate");
    const b = await read("/api/issues/B", an);
    expect([b.issue.closed, b.issue.contentsCleanedAt, b.contents.length, b.contents.every((c: any) => c.translation)]).toEqual([false, null, 3, true]);
    expect(await unread()).toBe(before);
    // Đối chứng: comment viết sau đó thì có dấu chưa đọc.
    at("2026-12-01T07:00:00Z");
    await harness("/github/issues", [issue("B", 2, "2026-12-01T07:00:00Z", { comments: [comment("Bc", "2026-10-01T04:00:00Z"), comment("moi", "2026-12-01T07:00:00Z")] })]);
    await harness("/poll");
    await harness("/translate");
    expect(await unread()).toBe(before + 1);

    expect(await put({ enabled: false })).toMatchObject([200, { rule: null, lastRun: run }]);
  });

  it("231 AC-6 issue đã dọn, tải lại, dịch lại rồi mới mở lại: bộ đệm cũ đã mất mà vẫn không trả tiền AI lần nữa cho chữ đang có bản dịch đúng", async () => {
    await put({ enabled: true, afterDays: 30, previewId: (await preview()).previewId });
    await harness("/issue-cleanup");
    await send("POST", "/api/issues/A/load", admin(), {});
    await send("POST", "/api/issues/A/translate-now", admin(), {});
    await harness("/translate");
    await send("PUT", "/api/issues/A/inbox-pin", admin(), { pinned: true }); // giữ nội dung qua lượt dọn sau
    const ready = (await read("/api/issues/A")).contents;
    at("2027-01-15T03:00:00Z");
    await harness("/poll");
    expect((await harness("/issue-cleanup")).run).toMatchObject({ cleaned: 0, cacheEntries: 2 }); // body và comment của A, vừa đủ 30 ngày
    const calls = (await read("/__test__/translator/engine-calls")).calls.length;
    await harness("/github/issues", [issue("A", 1, "2027-01-15T02:00:00Z")]);
    await harness("/poll");
    await harness("/translate");
    const a = await read("/api/issues/A");
    expect([a.issue.closed, a.contents, (await read("/__test__/translator/engine-calls")).calls.length]).toEqual([false, ready, calls]);
  });

  it("231 AC-2 con số của bộ đệm theo đúng số ngày đang xem, và bật được với mọi số ngày", async () => {
    at("2026-10-16T02:00:00Z"); // dịch trong ngày 1/10 giờ VN thì đủ 14 ngày từ 0 giờ ngày 16/10
    expect([(await preview(14)).cache.entries, (await preview(15)).cache.entries]).toEqual([5, 0]);
    expect(await put({ enabled: true, afterDays: 15, previewId: (await preview(15)).previewId })).toMatchObject([200, { rule: { afterDays: 15 } }]);
    expect(await put({ enabled: true, afterDays: 14, previewId: (await preview(14)).previewId })).toMatchObject([200, { rule: { afterDays: 14 } }]);
    expect((await harness("/issue-cleanup")).run).toMatchObject({ cleaned: 0, cacheEntries: 5 });
  });

  it("AC-5 người được nhắc tên mà GitHub đang lỗi nên không tra lại được login: issue vẫn được giữ", async () => {
    await member("an");
    const opens = async () => {
      const cookie = `${deps.identity.cookieName}=${(await harness("/identity/sessions", { username: "an" })).token}`;
      return (await read("/api/account/github-login", cookie)).status.state;
    };
    await harness("/github/issues", [issue("A", 1, "2026-10-02T02:00:00Z", { state: "CLOSED", body: "@an 本文" })]);
    await send("POST", "/api/issues/A/load", admin(), {});
    at("2027-01-15T03:00:00Z");
    await harness("/poll");
    await harness("/github/users", { logins: ["an"] });
    expect([await opens(), (await preview()).kept.involved]).toEqual(["matched", 1]);
    at("2027-01-17T03:00:00Z");
    await harness("/poll");
    await harness("/github/user-lookup-failures", { reason: "network", count: 5 });
    expect([await opens(), (await preview()).kept.involved]).toEqual(["unchecked", 1]);
  });
});
