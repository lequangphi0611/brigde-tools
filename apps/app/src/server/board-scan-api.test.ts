import { beforeEach, describe, expect, it } from "vitest";
import { buildDeps, type Deps } from "../composition-root.ts";
import type { Attention } from "../contexts/monitoring/application/attention.ts";
import type { DataOverview } from "../contexts/monitoring/application/data-overview.ts";
import { DEFAULT_SESSION_TOKEN } from "../test-harness/identity.ts";
import { createApp } from "./app.ts";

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
const at = (iso: string) => deps.harness!.clock.set(iso);
const scan = async (seq: number | string, body: unknown, cookie: string | null = admin()) => {
  const res = await send("PUT", `/api/projects/${seq}/scan`, cookie, body);
  return [res.status, await res.json()];
};
async function member(username: string): Promise<string> {
  await harness("/identity/accounts", { username, password: "mat-khau-dong-nghiep", role: "member" });
  await harness("/identity/access", { username, tools: [{ tool: "translator", projects: ["org:fake/2"] }] }, "PUT");
  return `${deps.identity.cookieName}=${(await harness("/identity/sessions", { username })).token}`;
}
const issue = (nodeId: string, updatedAt: string, over: object = {}) => ({ nodeId, repo: "acme/web", number: 9, url: `https://ghes.example/acme/web/issues/${nodeId}`, title: `件名${nodeId}`, body: "本文", updatedAt, assignees: [], comments: [], ...over });
const comment = (nodeId: string, createdAt: string) => ({ nodeId, author: "suzuki", body: "コメント", createdAt, updatedAt: createdAt });
const board2 = (...issues: object[]) => harness("/github/board", { project: { owner: "fake", number: 2 }, title: "Portal cũ", issues });
const toasts = async () => ((await (await app.request("/__test__/toasts")).json()) as unknown[]).length;

beforeEach(async () => {
  deps = buildDeps("fake");
  app = createApp(deps);
  at("2026-12-01T03:00:00Z");
  await harness("/projects", { projects: [{ owner: "fake", number: 1 }, { owner: "fake", number: 2 }] });
  await board2();
  await harness("/poll");
});

describe("PUT /api/projects/:seq/scan (018 AC-9)", () => {
  it("admin tạm dừng, quét lại; bấm lặp vẫn 200", async () => {
    const paused = { seq: 2, scan: { state: "paused", pausedAt: "2026-12-01T03:00:00.000Z" } };
    expect(await scan(2, { paused: true })).toEqual([200, paused]);
    at("2026-12-02T03:00:00Z");
    expect(await scan(2, { paused: true })).toEqual([200, paused]);
    expect(await scan(2, { paused: false })).toEqual([200, { seq: 2, scan: { state: "catching_up", pausedAt: "2026-12-01T03:00:00.000Z" } }]);
    await harness("/poll");
    expect(await scan(2, { paused: false })).toEqual([200, { seq: 2, scan: { state: "on", pausedAt: null } }]);
  });

  it("member 403, chưa đăng nhập 401, board lạ 404, thân sai 400", async () => {
    const an = await member("an");
    expect((await scan(2, { paused: true }, an))[0]).toBe(403);
    expect((await scan(2, { paused: true }, null))[0]).toBe(401);
    for (const seq of [99, "abc", 0]) expect(await scan(seq, { paused: true })).toEqual([404, { error: "project_not_found" }]);
    for (const body of [{}, { paused: "true" }, { paused: true, until: "x" }, []]) expect(await scan(2, body)).toEqual([400, { error: "invalid_input" }]);
    expect((await read("/api/status")).poll.projects.map((p: any) => p.scan.state)).toEqual(["on", "on"]);
  });
});

describe("tạm dừng rồi quét lại, trọn luồng (018)", () => {
  it("AC-1, AC-3 – AC-5 giữ dữ liệu và quyền xem, giữ job, dịch bù mà không toast, không chưa đọc", async () => {
    const an = await member("an");
    at("2026-12-01T03:15:00Z");
    await board2(issue("A", "2026-12-01T03:10:00Z"));
    await harness("/poll");
    await harness("/translate");
    expect([await toasts(), (await read("/api/unread", an)).count]).toEqual([1, 1]);
    expect((await send("PUT", "/api/unread/mark-all-read", an, { upTo: "2026-12-01T03:15:00.000Z" })).status).toBe(200);

    await board2(issue("A", "2026-12-01T03:10:00Z"), issue("B", "2026-12-01T03:20:00Z"));
    await harness("/poll");
    at("2026-12-05T03:00:00Z");
    await scan(2, { paused: true });
    expect(await read("/api/queue")).toMatchObject({ waiting: [], held: 1 });
    await harness("/translate");
    expect(await toasts()).toBe(1);
    expect(await read("/api/issues/B", an)).toMatchObject({ issue: { notScannedSince: "2026-12-05T03:00:00.000Z" }, queue: { waiting: false }, translateNow: { count: 2 } });
    const backlog = await read("/api/backlog?project=2", an);
    expect([backlog.project.scan, backlog.rows.length]).toEqual([{ state: "paused", pausedAt: "2026-12-05T03:00:00.000Z" }, 2]);

    const later = "2026-12-20T03:00:00Z";
    await board2(issue("A", later, { comments: [comment("c1", later)] }), issue("B", "2026-12-01T03:20:00Z"), issue("N", later));
    at("2026-12-21T03:00:00Z");
    await harness("/poll");
    expect((await send("GET", "/api/issues/N", an)).status).toBe(404);

    const before = await read("/api/unread", an);
    await scan(2, { paused: false });
    await harness("/poll");
    expect((await read("/api/queue")).waiting.map((j: any) => [j.issueId, j.reason]).sort()).toEqual([["A", "catch_up"], ["B", "catch_up"], ["N", "catch_up"]]);
    await harness("/translate");
    for (const id of ["A", "B", "N"]) {
      const view = await read(`/api/issues/${id}`, an);
      expect([id, view.contents.every((c: any) => c.translation), view.read.unread, view.issue.notScannedSince]).toEqual([id, true, false, null]);
    }
    expect([await toasts(), { ...(await read("/api/unread", an)), asOf: null }]).toEqual([1, { ...before, asOf: null }]);

    await board2(issue("A", later), issue("B", "2026-12-01T03:20:00Z"), issue("N", later), issue("M", "2026-12-21T03:00:00Z"));
    await harness("/poll");
    await harness("/translate");
    expect([await toasts(), (await read("/api/issues/M", an)).read.unread]).toEqual([2, true]);
  });

  it("AC-10 các trang vận hành và màn Project", async () => {
    await send("POST", "/api/usage", admin(), { tool: "translator", board: 2 });
    at("2027-01-04T03:00:00Z");
    await send("POST", "/api/usage", admin(), { tool: "translator", board: 1 });
    expect((await read<DataOverview>("/api/admin/data")).boards).toMatchObject({ idle: [{ seq: 2 }], paused: [] });
    await scan(2, { paused: true });
    const { boards } = await read<DataOverview>("/api/admin/data");
    const who = { state: "paused", pausedAt: "2027-01-04T03:00:00.000Z", pausedBy: expect.any(String) };
    expect([boards.idle, boards.paused]).toEqual([[], [{ seq: 2, title: "Portal cũ", owner: "fake", number: 2, removable: false, scan: who, issues: 0, bytes: 0, translations: 0, members: [] }]]);
    expect((await read<Attention>("/api/admin/attention")).items.some((i) => i.kind === "idle_board")).toBe(false);
    expect((await read("/api/projects/manage")).projects.map((p: any) => p.scan)).toEqual([{ state: "on", pausedAt: null, pausedBy: null }, who]);
  });

  it("AC-11 tạm dừng hết thì trang Tình trạng không báo quét trễ", async () => {
    at("2026-12-01T09:00:00Z");
    expect((await read("/api/status/summary")).problems).toContain("poll_overdue");
    await scan(1, { paused: true });
    await scan(2, { paused: true });
    await harness("/poll");
    expect((await read("/api/status/summary")).problems).not.toContain("poll_overdue");
  });
});
