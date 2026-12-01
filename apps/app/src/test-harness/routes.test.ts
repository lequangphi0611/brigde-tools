import { describe, expect, it } from "vitest";
import { buildDeps } from "../composition-root.ts";
import { createApp } from "../server/app.ts";

const snap = (nodeId: string, updatedAt: string) => ({ nodeId, repo: "o/r", number: 1, url: "u", title: "t", body: "b", assignees: [], updatedAt });

describe("AC-28 POST /__test__/poll", () => {
  it("BASELINE, rồi new=1, reset lại BASELINE; không chu kỳ nào tự chạy", async () => {
    const app = createApp(buildDeps("fake"));
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    const first = await (await post("/poll")).json();
    expect(first).toMatchObject({ status: "BASELINE", stats: { issues: 1 } });
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z"), snap("B", "2026-11-20T10:30:00Z")]);
    expect(await (await post("/poll")).json()).toMatchObject({ status: "OK", stats: { newIssues: 1 } });
    await post("/reset");
    await post("/github/issues", [snap("A", "2026-11-20T10:00:00Z")]);
    expect(await (await post("/poll")).json()).toMatchObject({ status: "BASELINE" });
  });
});

describe("AC-22 chế độ fake: chạy hàng đợi dịch tất định", () => {
  it("poll tạo job, translate dịch, lỗi nạp trước rồi thử lại theo đồng hồ, reset dọn sạch", async () => {
    const deps = buildDeps("fake");
    const app = createApp(deps);
    const post = async (path: string, body?: unknown) =>
      app.request(`/__test__${path}`, { method: "POST", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const count = (table: string) => (deps.storage.raw.prepare(`SELECT count(*) n FROM ${table}`).get() as { n: number }).n;
    const A = snap("A", "2026-11-20T10:00:00Z");
    const N = snap("N", "2026-11-20T10:30:00Z");

    await post("/github/issues", [A]);
    await post("/poll");
    await post("/github/issues", [A, N]);
    await post("/poll");
    expect(count("job")).toBe(1);
    expect(count("content_translation")).toBe(0);
    expect(deps.storage.raw.prepare("SELECT count(*) n FROM translation").get()).toMatchObject({ n: 0 }); // chưa có lời gọi dịch nào

    expect(await (await post("/translate")).json()).toEqual({ ok: 1, retried: 0, failed: 0, skipped: 0, remaining: 0 });
    expect(count("job")).toBe(0);
    const text = deps.storage.raw.prepare("SELECT text FROM content_translation WHERE content_id = 'title:N'").get() as { text: string };
    expect(text.text).toBe("[vi] t");

    expect((await post("/translator/failures", { count: 1, reason: "timeout" })).status).toBe(200);
    expect((await post("/translator/failures", { count: 1, reason: "bogus" })).status).toBe(400);
    const N2 = { ...snap("N", "2026-11-20T11:00:00Z"), comments: [{ nodeId: "c1", author: "u", body: "コメント", createdAt: "2026-11-20T11:00:00Z", updatedAt: "2026-11-20T11:00:00Z" }] };
    await post("/github/issues", [A, N2]);
    await post("/poll");
    expect(await (await post("/translate")).json()).toMatchObject({ retried: 1, remaining: 1 });
    const next = (deps.storage.raw.prepare("SELECT next_attempt_at n FROM job").get() as { n: string }).n;
    await post("/clock", { now: next });
    expect(await (await post("/translate")).json()).toMatchObject({ ok: 1, remaining: 0 });

    await post("/translator/failures", { count: 2, reason: "bad_output" });
    await post("/github/issues", [A, N]);
    await post("/poll");
    await post("/reset");
    expect(count("job")).toBe(0);
    expect(count("content_translation")).toBe(0);
    expect(deps.harness!.scriptedTranslator.pendingFailures).toBe(0);
  });
});
