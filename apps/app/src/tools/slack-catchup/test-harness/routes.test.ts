import { describe, expect, it } from "vitest";
import type { SlackCallOptions, SlackUserToken } from "../shared/ports/slack-gateway.port.ts";
import { FAKE_SLACK_WORKSPACES, FakeSlackGateway } from "./fake-slack-gateway.ts";
import type { AllowedWorkspace } from "../contexts/catchup/domain/allowed-workspace.ts";
import type { MemoResult, NewMemo } from "../contexts/catchup/application/memo-repository.port.ts";
import { FakeCatchupAiControl } from "./fake-catchup-ai.ts";
import { slackCatchupHarness } from "./routes.ts";

const TOKEN = FAKE_SLACK_WORKSPACES[0]!.token as SlackUserToken;
const TOKEN_B = FAKE_SLACK_WORKSPACES[1]!.token as SlackUserToken;
const opts: SlackCallOptions = { timeoutMs: 10_000 };

function setup() {
  const slack = new FakeSlackGateway(...FAKE_SLACK_WORKSPACES);
  const ai = new FakeCatchupAiControl();
  const stopped: number[] = [];
  const created: NewMemo[] = [];
  const finished: Array<{ id: number; result: MemoResult }> = [];
  const aiStats: Array<{ id: number; calls: number }> = [];
  const signals: unknown[] = [];
  const h = slackCatchupHarness({
    slack,
    ai,
    memoRuns: { stopIn: (id) => void stopped.push(id) },
    memos: { create: (memo) => created.push(memo), finish: (id, result) => (finished.push({ id, result }), true), addAiCalls: (id, calls) => void aiStats.push({ id, calls: calls.length }) },
    signals: { signal: (topics, to) => void signals.push({ topics, to }) },
    workspaces: { list: () => [{ id: 1, name: "Dự án A", host: "duan-a.slack.com" }, { id: 2, name: "Dự án B", host: "duan-b.slack.com" }] as unknown as readonly AllowedWorkspace[] },
    userIdOf: (username) => (username === "fake-user" ? 7 : null),
    clock: { now: () => new Date("2026-12-01T02:00:00.000Z") },
  });
  const post = (path: string, body: unknown) =>
    h.routes.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const authTests = async () => (await h.routes.request("/slack")).json();
  return { slack, h, ai, stopped, created, finished, aiStats, signals, post, authTests };
}

describe("harness Slack Catchup (174f, hợp đồng testing-harness.md)", () => {
  it("/slack/workspace đổi câu trả lời auth.test của đúng workspace, khoá vắng giữ nguyên", async () => {
    const { slack, post } = setup();
    expect((await post("/slack/workspace", { token: TOKEN, scopes: null, isEnterpriseInstall: true })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true, value: { scopes: null, isEnterpriseInstall: true, url: "https://duan-a.slack.com/", enterpriseId: "E0FAKE" } });
    expect((await post("/slack/workspace", { token: TOKEN, url: null, enterpriseId: "E0KHAC" })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true, value: { url: null, enterpriseId: "E0KHAC", scopes: null } });
    expect(await slack.authTest(FAKE_SLACK_WORKSPACES[1]!.token as SlackUserToken, opts)).toMatchObject({ ok: true, value: { isEnterpriseInstall: false } });
  });

  it("/slack/fail xếp lỗi cho lời gọi kế tiếp; GET /slack đếm auth.test", async () => {
    const { slack, post, authTests } = setup();
    expect(await authTests()).toEqual({ authTests: 0 });
    expect((await post("/slack/fail", { failures: [{ kind: "rate_limited", retryAfterSec: 30 }] })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toEqual({ ok: false, failure: { kind: "rate_limited", retryAfterSec: 30 } });
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true });
    expect(await authTests()).toEqual({ authTests: 2 });
  });

  it("/slack/fail kèm token: chỉ lời gọi của workspace đó nhận lỗi; token lạ → 404, không xếp gì", async () => {
    const { slack, post } = setup();
    const failure = { kind: "slack_error", code: "internal_error" } as const;
    expect((await post("/slack/fail", { token: TOKEN_B, failures: [failure] })).status).toBe(200);
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true });
    expect(await slack.probe(opts)).toMatchObject({ ok: true });
    expect(await slack.listMyChannels(TOKEN_B, null, opts)).toEqual({ ok: false, failure });
    expect(await slack.listMyChannels(TOKEN_B, null, opts)).toMatchObject({ ok: true });
    const res = await post("/slack/fail", { token: "xoxp-la", failures: [failure] });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown_token" });
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true });
  });

  it("/slack/channels thay danh sách của đúng workspace, mã đã có giữ tin mẫu; /reset trả về đầu", async () => {
    const { slack, h, post } = setup();
    const channels = [
      { id: "C0FAKEA001", name: "ten-moi" },
      { id: "C0NEW00001", name: "", isPrivate: true, isOrgShared: true, isExtShared: null },
    ];
    expect((await post("/slack/channels", { token: TOKEN, channels })).status).toBe(200);
    expect(await slack.listMyChannels(TOKEN, null, opts)).toEqual({
      ok: true,
      value: {
        items: [
          { id: "C0FAKEA001", name: "ten-moi", isPrivate: false, isOrgShared: false, isExtShared: false },
          { id: "C0NEW00001", name: "", isPrivate: true, isOrgShared: true, isExtShared: null },
        ],
        nextCursor: null,
        hasMore: false,
      },
    });
    const history = await slack.history(TOKEN, { channelId: "C0FAKEA001", oldest: "0", latest: "9999999999", cursor: null, limit: 100 }, opts);
    expect(history.ok && history.value.items.length).toBeGreaterThan(0);
    expect(await slack.listMyChannels(TOKEN_B, null, opts)).toMatchObject({ ok: true, value: { items: [{ id: "C0FAKEB001" }, { id: "C0FAKEAB01" }] } });
    h.reset();
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true, value: { items: [{ name: "du-an-a" }, { name: "noi-bo-a" }] } });
  });

  it.each([
    ["/slack/channels", "{"],
    ["/slack/channels", { token: TOKEN }],
    ["/slack/channels", { token: TOKEN, channels: [{ id: "C0NEW00001" }] }],
    ["/slack/channels", { token: TOKEN, channels: [{ id: "C0NEW00001", name: "a", topic: "x" }] }],
    ["/slack/workspace", "{"],
    ["/slack/workspace", {}],
    ["/slack/workspace", { token: TOKEN, teamId: "T1" }],
    ["/slack/fail", { failures: [] }],
    ["/slack/fail", { failures: [{ kind: "unreachable" }] }],
    ["/slack/fail", { failures: [{ kind: "rate_limited", retryAfterSec: null }], extra: 1 }],
  ])("thân sai: %s %j → 400 invalid_body", async (path, body) => {
    const { post } = setup();
    const res = await post(path, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
  });

  it("token không thuộc workspace giả nào → 404", async () => {
    const { post } = setup();
    expect((await post("/slack/workspace", { token: "xoxp-la", scopes: [] })).status).toBe(404);
    expect((await post("/slack/channels", { token: "xoxp-la", channels: [] })).status).toBe(404);
  });
});

const query = { channelId: "C0FAKEA001", oldest: "0", latest: "9999999999", cursor: null, limit: 100 };
const settled = async (p: Promise<unknown>): Promise<boolean> => Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 10))]);

describe("harness Slack Catchup (176f)", () => {
  it("/slack/fail kèm channelId: chỉ history và replies của channel đó nhận lỗi", async () => {
    const { slack, post } = setup();
    const failure = { kind: "slack_error", code: "internal_error" } as const;
    expect((await post("/slack/fail", { channelId: "C0FAKEA001", failures: [failure] })).status).toBe(200);
    expect(await slack.authTest(TOKEN, opts)).toMatchObject({ ok: true });
    expect(await slack.listMyChannels(TOKEN, null, opts)).toMatchObject({ ok: true });
    expect(await slack.history(TOKEN_B, { ...query, channelId: "C0FAKEB001" }, opts)).toMatchObject({ ok: true });
    expect(await slack.history(TOKEN, query, opts)).toEqual({ ok: false, failure });
    expect(await slack.history(TOKEN, query, opts)).toMatchObject({ ok: true });
  });

  it("/slack/hold treo việc đọc đúng channel tới /slack/release; signal huỷ thì trả lỗi ngay", async () => {
    const { slack, post } = setup();
    expect((await post("/slack/hold", { channelId: "C0FAKEA001" })).status).toBe(200);
    expect(await slack.history(TOKEN_B, { ...query, channelId: "C0FAKEB001" }, opts)).toMatchObject({ ok: true });
    const held = slack.history(TOKEN, query, opts);
    expect(await settled(held)).toBe(false);
    const abort = new AbortController();
    const cut = slack.history(TOKEN, query, { ...opts, signal: abort.signal });
    abort.abort();
    expect(await cut).toMatchObject({ ok: false });
    await post("/slack/release", {});
    expect(await held).toMatchObject({ ok: true });
  });

  it("/ai/hold, /ai/release, /ai/fail và GET /ai", async () => {
    const { ai, h, post } = setup();
    const content = JSON.stringify({ reader: { callNames: ["anh Nam"] } });
    expect((await post("/ai/fail", { failures: [{ reason: "rate_limited", retryAfterSec: 120 }] })).status).toBe(200);
    await post("/ai/hold", {});
    expect(await ai.next(content, undefined)).toEqual({ fail: { reason: "rate_limited", retryAfterSec: 120 } });
    const held = ai.next("{}", undefined);
    expect(await settled(held)).toBe(false);
    const abort = new AbortController();
    const cut = ai.next("{}", abort.signal);
    abort.abort();
    expect(await cut).toBe("aborted");
    await post("/ai/release", {});
    expect(await held).toBe("ok");
    expect(await (await h.routes.request("/ai")).json()).toEqual({ calls: 3, callNames: ["anh Nam"] });
    h.reset();
    expect(await (await h.routes.request("/ai")).json()).toEqual({ calls: 0, callNames: null });
  });

  it("/memos/interrupted ghi một hàng running; stopMemos dừng theo từng workspace", async () => {
    const { h, post, created, stopped } = setup();
    const body = { from: "2026-11-24", to: "2026-11-25", channels: [{ workspaceId: 1, channelId: "C0FAKEA001" }] };
    expect((await post("/memos/interrupted", body)).status).toBe(200);
    expect(created).toEqual([
      {
        userId: 7,
        from: "2026-11-24",
        to: "2026-11-25",
        callNames: [],
        createdAt: "2026-12-01T02:00:00.000Z",
        channels: [{ label: "ch1", workspaceId: 1, workspaceName: "Dự án A", workspaceHost: "duan-a.slack.com", channelId: "C0FAKEA001", name: "du-an-a", isPrivate: false }],
      },
    ]);
    expect((await post("/memos/interrupted", { ...body, username: "la" })).status).toBe(404);
    expect((await post("/memos/interrupted", { ...body, channels: [{ workspaceId: 9, channelId: "C0FAKEA001" }] })).status).toBe(404);
    expect((await post("/memos/interrupted", { ...body, channels: [{ workspaceId: 1, channelId: "C0KHONGCO" }] })).status).toBe(404);
    expect(created).toHaveLength(1);
    await h.stopMemos();
    expect(stopped).toEqual([1, 2]);
  });

  it.each([
    ["/slack/hold", {}],
    ["/slack/fail", { channelId: "a b", failures: [{ kind: "redirected" }] }],
    ["/ai/fail", { failures: [] }],
    ["/ai/fail", { failures: [{ reason: "la" }] }],
    ["/memos/interrupted", { from: "2026-11-24", to: "2026-11-25", channels: [] }],
    ["/memos/interrupted", "{"],
  ])("%s thân sai → 400 invalid_body", async (path, body) => {
    const { post } = setup();
    const res = await post(path, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_body" });
  });
});

describe("harness Slack Catchup (177f): gieo memo đã có kết quả", () => {
  const channel = (over: Record<string, unknown> = {}) => ({ workspaceId: 1, channelId: "C0FAKEA001", read: "ok", ...over });
  const body = (over: Record<string, unknown> = {}) => ({ from: "2026-11-24", to: "2026-11-25", status: "done", channels: [channel()], ...over });

  it("ghi running rồi finish đúng dạng server lưu; ý bị rơi, việc chờ tôi bị gộp chỗ khác và covered do code tính; phát tín hiệu", async () => {
    const { post, created, finished, aiStats, signals } = setup();
    const res = await post(
      "/memos",
      body({
        channels: [
          channel({
            points: [
              { group: "waiting_on_me", text: "Duyệt thiết kế", messages: [{ ts: "200.000100", threadTs: "100.000100" }] },
              { group: "fyi", text: "Ý bị rơi", messages: [{ ts: "300.000100" }] },
            ],
            coverage: { threadsWithoutPoints: ["100.000100"] },
            mentions: [
              { ts: "200.000100", threadTs: "100.000100", kind: "tag" },
              { ts: "300.000100", kind: "name" },
            ],
          }),
        ],
        merge: { status: "done", items: [{ group: "decided", text: "Gộp", pointCodes: ["ch1-p1"] }] },
      }),
    );
    expect(await res.json()).toEqual({ ok: true, id: 1 });
    expect(created).toMatchObject([{ userId: 7, channels: [{ label: "ch1", name: "du-an-a", workspaceHost: "duan-a.slack.com" }] }]);
    const { result } = finished[0]!;
    expect(result).toMatchObject({ status: "done", reason: null, finishedAt: "2026-12-01T02:00:00.000Z" });
    expect(result.content).toMatchObject({
      status: "done",
      droppedPoints: ["ch1-p2"],
      waitingMoved: ["ch1-p1"],
      mentions: [
        { channel: "ch1", code: "m2", kind: "tag", covered: true },
        { channel: "ch1", code: "m3", kind: "name", covered: false },
      ],
    });
    expect(result.channels[0]).toMatchObject({
      read: "ok",
      counts: { messages: 3, lookbackDays: 30 },
      summary: { status: "done", points: [{ code: "p1", messageCodes: ["m2"] }, { code: "p2", messageCodes: ["m3"] }], coverage: { threadsWithoutPoints: ["m1"] } },
      messages: [
        { code: "m1", ts: "100.000100", threadTs: null },
        { code: "m2", ts: "200.000100", threadTs: "100.000100" },
        { code: "m3", ts: "300.000100", threadTs: null },
      ],
    });
    expect(aiStats).toEqual([{ id: 1, calls: 1 }]);
    expect(signals).toEqual([{ topics: ["slack-catchup.memo"], to: { userId: 7 } }]);
  });

  it("vắng merge: mỗi ý một mục; ghép không done: mọi ý bị rơi; không đọc được channel nào: không có nội dung", async () => {
    const { post, finished, aiStats } = setup();
    const points = [{ group: "fyi", text: "A", messages: [{ ts: "1.000100" }] }];
    await post("/memos", body({ channels: [channel({ points })] }));
    await post("/memos", body({ status: "partial", channels: [channel({ points })], merge: { status: "failed", reason: "bad_output" } }));
    await post("/memos", body({ status: "failed", reason: "no_channel_read", channels: [channel({ read: "slack_error" })] }));
    await post("/memos", body({ channels: [channel()] }));
    expect(finished[0]!.result.content).toMatchObject({ status: "done", items: [{ pointCodes: ["ch1-p1"] }], droppedPoints: [] });
    expect(finished[1]!.result.content).toMatchObject({ status: "failed", reason: "bad_output", items: [], droppedPoints: ["ch1-p1"], waitingMoved: [] });
    expect(finished[2]!.result).toMatchObject({ content: null, channels: [{ read: "slack_error", counts: null, summary: null, messages: [] }] });
    expect(finished[3]!.result.content).toMatchObject({ status: "skipped" });
    expect(aiStats.map((s) => s.calls)).toEqual([1, 1, 0, 0]);
  });

  it("thân sai → 400, người hoặc channel lạ → 404, không ghi gì", async () => {
    const { post, created } = setup();
    for (const bad of [body({ channels: [] }), body({ status: "running" }), body({ extra: 1 }), "{"]) expect((await post("/memos", bad)).status).toBe(400);
    expect((await post("/memos", body({ username: "la" }))).status).toBe(404);
    expect((await post("/memos", body({ channels: [channel({ channelId: "C0KHONGCO" })] }))).status).toBe(404);
    expect((await post("/memos", body({ channels: [channel({ workspaceId: 9 })] }))).status).toBe(404);
    expect(created).toEqual([]);
  });
});
