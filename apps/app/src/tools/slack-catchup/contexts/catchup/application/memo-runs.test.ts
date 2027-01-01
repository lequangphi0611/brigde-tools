import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { SealedSecret } from "../../../../../shared/ports/secret-cipher.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { SlackCallFailure } from "../../../shared/ports/slack-gateway.port.ts";
import { fakeCatchupAnswer } from "../../../test-harness/fake-catchup-answer.ts";
import { FakeSlackGateway, type FakeSlackRoot, type FakeSlackWorkspace } from "../../../test-harness/fake-slack-gateway.ts";
import type { AllowedWorkspace } from "../domain/allowed-workspace.ts";
import type { CatchupChannel } from "../domain/channel-list.ts";
import { parseSlackUserToken } from "../domain/slack-user-token.ts";
import { parseSlackAllowedDomain } from "../domain/slack-workspace.ts";
import { SqliteMemoRepository } from "../infrastructure/sqlite-memo-repository.ts";
import type { CatchupAiCall, CatchupAiFailureReason, CatchupAiRequest } from "./catchup-ai.port.ts";
import type { CheckSelectionResult } from "./catchup-channels.ts";
import { MEMO_READ_DEADLINE_MS } from "./create-memo.ts";
import type { MemoChannelNotes, MemoContent } from "./memo-repository.port.ts";
import { CATCHUP_MEMO_TOPIC, MemoRuns, type NewMemoInput } from "./memo-runs.ts";
import type { SlackCredentialResult, VerifySlackResult } from "./slack-credentials.ts";

const PHI = 7;
const MAI = 8;
const FROM = "2026-11-24";
const START = Date.UTC(2026, 10, 23, 17) / 1000; // 00:00 24/11 giờ VN
const ts = (minute: number): string => `${START + minute * 60}.000100`;
/** Dấu hiệu nhận biết: không được có trong DB hay log. */
const SECRET = "CHU-TIN-GOC";
const tokenOf = (n: number): string => `xoxp-test-workspace-${n}-000000000000000000`;
const readerOf = (n: number): string => `U0PHI${n}`;

const rootsOf = (n: number): readonly FakeSlackRoot[] => [
  { ts: ts(10), userId: "U0PEER", text: `<@${readerOf(n)}> ${SECRET} duyệt giúp`, replies: [{ ts: ts(20), userId: "U0PEER", text: `${SECRET} trả lời` }] },
  { ts: ts(30), userId: "U0PEER", text: `${SECRET} tin lẻ` },
];
const workspace = (n: number, over: Partial<FakeSlackWorkspace> = {}): FakeSlackWorkspace => ({
  token: tokenOf(n),
  auth: { url: null, teamId: null, userId: readerOf(n), enterpriseId: null, isEnterpriseInstall: false },
  scopes: [],
  users: { [readerOf(n)]: "Phi", U0PEER: "NGUOI-VIET" },
  channels: [1, 2, 3].map((i) => ({ id: `C${n}${i}`, name: `kenh-${n}${i}`, isPrivate: false, isOrgShared: false, isExtShared: false, roots: rootsOf(n) })),
  ...over,
});
const allowed = (id: number): AllowedWorkspace => ({ id, name: `W${id}`, host: parseSlackAllowedDomain(`w${id}`)!, addedAt: "" });
const picked = (workspaceId: number, channelId: string): CatchupChannel => ({ workspaceId, channelId, name: `kenh ${channelId}`, isPrivate: false, isExternal: false, alsoInWorkspaceIds: [] });
const input = (over: Partial<NewMemoInput> = {}): NewMemoInput => ({ channels: [{ workspaceId: 1, channelId: "C11" }, { workspaceId: 2, channelId: "C21" }], from: FROM, to: "2026-11-25", callNames: ["anh Phi"], ...over });

let db: Database;
let slack: FakeSlackGateway;
let runs: MemoRuns;
let lines: string[];
let signalled: Array<readonly [readonly string[], number | undefined]>;
let connected: Set<number>;
/** Workspace còn trong danh sách của admin. */
let listed: number[];
let verify: (workspaceId: number) => VerifySlackResult;
let selection: CheckSelectionResult;
let unavailable: "gateway_not_confirmed" | "gateway_changed" | "key_not_set" | null;
let answer: (request: CatchupAiRequest, signal: AbortSignal | undefined) => Promise<CatchupAiCall>;
let sent: CatchupAiRequest[];
let checks: string[];
let at: number;
const clock = new ControllableClock();

const reply = (r: CatchupAiRequest): CatchupAiCall => ({ ok: true, output: fakeCatchupAnswer(r.content), model: "m", usage: { inputTokens: 100, outputTokens: 10 } });
const isMerge = (r: CatchupAiRequest): boolean => (JSON.parse(r.content) as { task: string }).task === "merge_memo";
const fail = (reason: CatchupAiFailureReason): CatchupAiCall => ({ ok: false, reason });
/** Treo tới khi bị cắt. */
const hang = (signal: AbortSignal | undefined): Promise<CatchupAiCall> => new Promise((resolve) => signal?.addEventListener("abort", () => resolve(fail("aborted")), { once: true }));

function build(): MemoRuns {
  return new MemoRuns({
    channels: { checkSelection: async () => (checks.push("selection"), selection) },
    credentials: {
      forUser: (userId, id): SlackCredentialResult => {
        const parsed = parseSlackUserToken(tokenOf(id));
        if (!parsed.ok || !connected.has(id)) return { ok: false, reason: "needs_reentry" };
        return { ok: true, userId, workspace: allowed(id), token: parsed.token, slackUserId: readerOf(id), ref: "ref" as SealedSecret };
      },
      verify: async (_userId, id) => (checks.push(`verify:${id}`), verify(id)),
      reportFailure: (c, failure: SlackCallFailure) => {
        if (failure.kind === "slack_error" && failure.code === "token_revoked") connected.delete(c.workspace.id);
      },
    },
    workspaces: { list: () => listed.map(allowed) },
    slack,
    ai: {
      unavailableFor: () => (checks.push("ai"), unavailable),
      forUser: () => ({ call: (r, { signal }) => (sent.push(r), answer(r, signal)) }),
    },
    memos: new SqliteMemoRepository(db),
    unitOfWork: new SqliteUnitOfWork(db),
    clock,
    wait: async (ms) => void (at += ms),
    now: () => at,
    signals: { signal: (topics, target) => void signalled.push([topics, target?.userId]) },
    classifyStorageError: () => ({ sqliteCode: 1 }),
    log: (l) => void lines.push(l),
  });
}

beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  slack = new FakeSlackGateway(workspace(1), workspace(2));
  connected = new Set([1, 2]);
  listed = [1, 2];
  verify = () => ({ kind: "ok" });
  selection = { ok: true, selection: { channels: [picked(1, "C11"), picked(2, "C21")], from: FROM, to: "2026-11-25" } };
  unavailable = null;
  answer = async (r) => reply(r);
  [lines, signalled, sent, checks, at] = [[], [], [], [], 0];
  runs = build();
});
afterEach(() => {
  try {
    db.close();
  } catch {
    // test tắt app đã đóng
  }
});

const begin = async (over: Partial<NewMemoInput> = {}, userId = PHI): Promise<number> => {
  const r = await runs.start(userId, input(over));
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.memo.id;
};
const latest = () => runs.latest(PHI).memo!;
const until = async (ready: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !ready(); i++) await new Promise((r) => setImmediate(r));
  expect(ready()).toBe(true);
};
const finished = () => until(() => latest().status !== "running");
const stored = (id: number) => {
  const memo = db.raw.prepare("SELECT content FROM catchup_memo WHERE id = ?").get(id) as { content: string | null };
  const notes = db.raw.prepare("SELECT notes FROM catchup_memo_channel WHERE memo_id = ? ORDER BY position").all(id) as Array<{ notes: string | null }>;
  return { content: memo.content === null ? null : (JSON.parse(memo.content) as MemoContent), notes: notes.map((n) => (n.notes === null ? null : (JSON.parse(n.notes) as MemoChannelNotes))) };
};
const dump = (): string => JSON.stringify(["catchup_memo", "catchup_memo_channel", "catchup_memo_ai_call"].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all()));

describe("176 AC-1, AC-7, AC-10 tạo memo trọn vẹn", () => {
  it("trả ngay memo đang chạy, chạy nền tới done; ý, memo gộp và chỗ của tin được dẫn đều lưu", async () => {
    const r = await runs.start(PHI, input());
    expect(r).toMatchObject({ ok: true, memo: { status: "running", from: FROM, to: "2026-11-25", callNames: ["anh Phi"], progress: { step: "reading", done: 0, total: 2 }, channels: [{ label: "ch1", workspaceName: "W1", read: null }, { label: "ch2", workspaceId: 2, read: null }] } });
    await finished();
    expect(latest()).toMatchObject({ status: "done", reason: null, progress: null, finishedAt: expect.any(String), channels: [{ read: "ok" }, { read: "ok" }], ai: { calls: 3, inputTokens: 300, outputTokens: 30 } });
    const { content, notes } = stored(latest().id);
    expect(content).toMatchObject({ status: "done", droppedPoints: [], waitingMoved: [], model: "m" });
    expect(content?.items.map((i) => i.pointCodes)).toEqual([["ch1-p1"], ["ch2-p1"]]);
    // Tin nhắc tên theo mã Slack của người đọc ở từng workspace.
    expect(content?.mentions).toEqual([{ channel: "ch1", code: "m1", kind: "tag", covered: true }, { channel: "ch2", code: "m1", kind: "tag", covered: true }]);
    expect(notes[0]).toMatchObject({ read: "ok", counts: { messages: 3, threadsRead: 1, lookbackDays: 30 }, summary: { status: "done", points: [{ code: "p1", messageCodes: ["m1"] }] }, messages: [{ code: "m1", ts: ts(10), threadTs: null }] });
  });

  it("177 AC-7 AI cho thread là không có gì: memo vẫn done, nhưng thread đó còn nguyên chỗ và link trong độ phủ", async () => {
    // Tin m1 (tin gốc của thread) và m2 không được ý nào dẫn; chỉ tin lẻ m3 có ý.
    answer = async (r) => (isMerge(r) ? reply(r) : { ok: true, output: { points: [{ group: "fyi", text: "ý", messageCodes: ["m3"] }], threads: [{ threadCode: "m1", verdict: "nothing" }] }, model: "m" });
    const id = await begin();
    await until(() => latest().status !== "running");
    expect(latest().status).toBe("done");
    expect(stored(id).notes[0]?.messages).toEqual([{ code: "m1", ts: ts(10), threadTs: null }, { code: "m3", ts: ts(30), threadTs: null }]);
    const link = (n: number) => `https://w${n}.slack.com/archives/C${n}1/p${ts(10).replace(".", "")}`;
    expect(runs.read(PHI, id)?.detail?.coverage.map((c) => c.summary)).toMatchObject([1, 2].map((n) => ({ status: "done", messagesUncited: 2, threadsUnjudged: [], threadsWithoutPoints: [{ link: link(n), inThread: false }] })));
  });

  it("mỗi channel chỉ đọc bằng token của workspace của nó và chỉ channel đã chọn; AI nhận tên người viết và cách gọi", async () => {
    await begin();
    await finished();
    expect([...new Set(slack.calls.flatMap((c) => c.channelId ?? []))]).toEqual(["C11", "C21"]);
    const contents = sent.filter((r) => !isMerge(r)).map((r) => JSON.parse(r.content) as { reader: { slackUserId: string; callNames: string[] }; messages: Array<{ authorName: string }> });
    expect(contents.map((c) => [c.reader.slackUserId, c.reader.callNames, c.messages[0]!.authorName])).toEqual([["U0PHI1", ["anh Phi"], "NGUOI-VIET"], ["U0PHI2", ["anh Phi"], "NGUOI-VIET"]]);
  });

  it("không lưu chữ tin gốc, người viết hay token; log chỉ mã và số; tín hiệu chỉ tới chủ memo", async () => {
    const id = await begin();
    await finished();
    expect(dump()).not.toMatch(/CHU-TIN-GOC|NGUOI-VIET|U0PEER|xoxp/);
    expect(lines).toEqual([
      `[catchup] MEMO_STARTED user=7 memo=${id} channels=2 days=2`,
      `[catchup] MEMO_FINISHED user=7 memo=${id} status=done reason=none aiCalls=3 retried=0 inputTokens=300 outputTokens=30 ms=0`,
    ]);
    expect(signalled.length).toBeGreaterThan(3);
    expect(signalled.every(([topics, userId]) => topics.length === 1 && topics[0] === CATCHUP_MEMO_TOPIC && userId === PHI)).toBe(true);
  });
});

describe("177 AC-22 tin không có chữ", () => {
  it("đếm vào ghi chú channel, kể cả channel không có tin nào có chữ; không gọi AI cho tin đó", async () => {
    const bare: readonly FakeSlackRoot[] = [{ ts: ts(10), userId: "U0PEER", text: "" }, { ts: ts(30), userId: "U0PEER", text: "" }];
    const only = (n: number) => workspace(n, { channels: [{ id: `C${n}1`, name: `kenh-${n}1`, isPrivate: false, isOrgShared: false, isExtShared: false, roots: bare }] });
    slack = new FakeSlackGateway(only(1), only(2));
    runs = build();
    const id = await begin();
    await finished();
    expect([latest().status, sent]).toEqual(["done", []]);
    expect(stored(id).notes.map((n) => [n?.counts?.messages, n?.counts?.messagesWithoutText])).toEqual([[0, 2], [0, 2]]);
    expect(runs.read(PHI, id)?.detail?.coverage.map((c) => c.counts?.messagesWithoutText)).toEqual([2, 2]);
  });
});

describe("176 AC-2, AC-3, AC-4 kiểm trước khi chạy", () => {
  it("thứ tự: AI, lựa chọn, rồi token của từng workspace; từ chối thì không đọc tin, không tạo hàng, tạo lại được ngay", async () => {
    const refusals: Array<[() => void, object, string[]]> = [
      [() => (unavailable = "gateway_not_confirmed"), { error: "ai_unavailable", reason: "gateway_not_confirmed" }, ["ai"]],
      [() => ((unavailable = null), (selection = { ok: false, problem: { reason: "channel_external", workspaceId: 1, channelId: "C11" } })), { error: "selection_invalid", problem: { reason: "channel_external", workspaceId: 1, channelId: "C11" } }, ["ai", "selection"]],
      [
        () => ((selection = { ok: true, selection: { channels: [picked(1, "C11"), picked(2, "C21"), picked(1, "C12")], from: FROM, to: FROM } }), (verify = (id) => (id === 2 ? { kind: "failed", failure: { reason: "scope_extra", scopes: ["chat:write"] } } : { kind: "ok" }))),
        { error: "slack_check_failed", workspaceId: 2, check: { reason: "scope_extra", scopes: ["chat:write"] } },
        ["ai", "selection", "verify:1", "verify:2"],
      ],
      [() => (verify = () => ({ kind: "unusable", reason: "secret_unreadable" })), { error: "selection_invalid", problem: { reason: "workspace_unavailable", workspaceId: 1, source: { state: "needs_reentry" } } }, ["ai", "selection", "verify:1", "verify:2"]],
    ];
    for (const [arrange, refusal, asked] of refusals) {
      arrange();
      checks = [];
      expect(await runs.start(PHI, input())).toEqual({ ok: false, ...refusal });
      expect(checks).toEqual(asked);
    }
    expect([slack.calls, sent, runs.latest(PHI)]).toEqual([[], [], { memo: null, busy: false, aiUnavailable: null }]);
    verify = () => ({ kind: "ok" });
    await begin();
    await finished();
    expect(latest().status).toBe("done");
  });

  it("cách gọi sai: từ chối trước mọi bước; đóng trang trong lúc kiểm: không tạo memo", async () => {
    expect(await runs.start(PHI, input({ callNames: ["x".repeat(41)] }))).toEqual({ ok: false, error: "invalid_call_names" });
    expect(checks).toEqual([]);
    const page = new AbortController();
    verify = () => (page.abort(), { kind: "ok" });
    expect(await runs.start(PHI, input(), { signal: page.signal })).toEqual({ ok: false, error: "request_closed" });
    expect(runs.latest(PHI)).toEqual({ memo: null, busy: false, aiUnavailable: null });
  });

  it("176f AC-14 latest nói trước AI của người gọi còn thiếu gì; không hỏi Slack, không gọi AI", () => {
    unavailable = "gateway_changed";
    expect(runs.latest(PHI)).toEqual({ memo: null, busy: false, aiUnavailable: "gateway_changed" });
    expect([slack.calls, sent]).toEqual([[], []]);
  });

  it("một memo mỗi lúc cho cả app, kể cả hai request cùng lúc", async () => {
    answer = (_r, signal) => hang(signal);
    const [first, second] = await Promise.all([runs.start(PHI, input()), runs.start(MAI, input())]);
    expect([first.ok, second]).toEqual([true, { ok: false, error: "memo_running" }]);
    expect([runs.latest(PHI).busy, runs.latest(MAI)]).toEqual([false, { memo: null, busy: true, aiUnavailable: null }]);
  });
});

describe("176 AC-9 thiếu một phần thì memo vẫn ra", () => {
  it("một channel lỗi Slack: partial, channel kia đủ; token bị từ chối thì channel sau cùng workspace không đọc nữa", async () => {
    selection = { ok: true, selection: { channels: [picked(1, "C11"), picked(1, "C12"), picked(2, "C21")], from: FROM, to: "2026-11-25" } };
    slack.failNext({ kind: "slack_error", code: "token_revoked" });
    await begin();
    await finished();
    expect(latest()).toMatchObject({ status: "partial", reason: null, channels: [{ read: "needs_reentry" }, { read: "needs_reentry" }, { read: "ok" }] });
    expect(slack.calls.filter((c) => c.channelId === "C12")).toEqual([]);
    expect(stored(latest().id).content?.items.map((i) => i.pointCodes)).toEqual([["ch3-p1"]]);
  });

  it("178 kết nối bị xoá ngay sau khi đọc xong channel của nó: channel đó ghi lý do, memo là partial chứ không done", async () => {
    const realHistory = slack.history.bind(slack);
    slack.history = async (...args) => {
      if (args[1].channelId === "C21") connected.delete(1);
      return realHistory(...args);
    };
    await begin();
    await finished();
    expect(latest()).toMatchObject({ status: "partial", channels: [{ read: "needs_reentry" }, { read: "ok" }] });
    expect(sent.some((r) => r.content.includes("U0PHI1"))).toBe(false);
  });

  it("hết trần thời gian đọc Slack: phần đã đọc vẫn thành memo", async () => {
    const realHistory = slack.history.bind(slack);
    slack.history = async (...args) => {
      const r = await realHistory(...args);
      if (args[1].channelId === "C21") at += MEMO_READ_DEADLINE_MS;
      return r;
    };
    await begin();
    await finished();
    expect(latest()).toMatchObject({ status: "partial", channels: [{ read: "ok" }, { read: "timeout" }] });
  });

  it("không đọc được channel nào: failed, không gọi AI", async () => {
    slack.unreachable = "dns";
    await begin();
    await finished();
    expect([latest().status, latest().reason, latest().channels.map((c) => c.read), sent]).toEqual(["failed", "no_channel_read", ["slack_unreachable", "slack_unreachable"], []]);
  });

  it("key bị từ chối giữa chừng: giữ ý đã có, không gộp, partial kèm lý do; bị từ chối ngay thì failed", async () => {
    answer = async (r) => (r.content.includes("U0PHI1") ? reply(r) : fail("key_rejected"));
    const id = await begin();
    await finished();
    expect([latest().status, latest().reason, sent.some(isMerge)]).toEqual(["partial", "key_rejected", false]);
    expect(stored(id)).toMatchObject({ content: { status: "stopped", items: [], droppedPoints: ["ch1-p1"] }, notes: [{ summary: { status: "done" } }, { summary: { status: "stopped" } }] });
    answer = async () => fail("gateway_changed");
    await begin();
    await finished();
    expect([latest().status, latest().reason]).toEqual(["failed", "gateway_changed"]);
  });

  it("gộp lỗi tạm: partial, mọi ý vẫn ở danh sách ý", async () => {
    answer = async (r) => (isMerge(r) ? fail("timeout") : reply(r));
    const id = await begin();
    await finished();
    expect([latest().status, latest().reason, stored(id).content?.droppedPoints]).toEqual(["partial", "timeout", ["ch1-p1", "ch2-p1"]]);
  });

  it("221 memo hỏng hay thiếu phần thì được báo cho chủ memo; memo đủ thì không", async () => {
    const reported: unknown[] = [];
    runs = new MemoRuns({ ...(runs as unknown as { deps: ConstructorParameters<typeof MemoRuns>[0] }).deps, errors: { report: (e) => void reported.push(e) } });
    await begin();
    await finished();
    expect(reported).toEqual([]);
    slack.unreachable = "dns";
    await begin();
    await finished();
    expect(reported).toEqual([{ kind: "external", tool: "slack-catchup", source: "memo", userId: PHI, code: "slack_failed", detail: "slack_unreachable" }]);
  });

  it("225 memo hỏng vì key: báo theo nguồn key của lần gọi bị từ chối", async () => {
    const reported: Array<[string, string]> = [];
    runs = new MemoRuns({ ...(runs as unknown as { deps: ConstructorParameters<typeof MemoRuns>[0] }).deps, errors: { report: (e) => void reported.push([e.kind, e.code]) } });
    for (const keySource of ["user", "app"] as const) {
      answer = async () => ({ ok: false, reason: "key_rejected", keySource });
      await begin();
      await finished();
    }
    expect(reported).toEqual([["input", "ai_failed"], ["external", "ai_failed"]]);
  });

  it("lỗi bất ngờ: failed internal, log chỉ có mã, tạo memo mới được", async () => {
    slack.history = () => Promise.reject(new Error(SECRET));
    await begin();
    await finished();
    expect([latest().status, latest().reason]).toEqual(["failed", "internal"]);
    expect(lines).toContain("[catchup] FAIL op=memo_run sqliteCode=1");
    expect(lines.join("\n")).not.toContain(SECRET);
    await begin();
  });
});

describe("176 AC-6 tiến độ và chờ giới hạn", () => {
  it("đọc theo channel, tóm theo phần, rồi gộp; báo đang chờ Slack hay gateway", async () => {
    const seen: string[] = [];
    runs = new MemoRuns({ ...(runs as unknown as { deps: ConstructorParameters<typeof MemoRuns>[0] }).deps, signals: { signal: () => void seen.push(progressText()) } });
    const progressText = (): string => {
      const p = latest().progress;
      return p === null ? "xong" : `${p.step} ${p.done}/${p.total}${p.waiting === null ? "" : ` chờ ${p.waiting}`}`;
    };
    let limited = false;
    answer = async (r) => {
      if (isMerge(r) || limited) return reply(r);
      limited = true;
      return { ok: false, reason: "rate_limited", retryAfterSec: 5 };
    };
    slack.failNext({ kind: "rate_limited", retryAfterSec: 3 });
    await begin();
    await finished();
    const steps = seen.filter((s, i) => s !== seen[i - 1]);
    expect(steps.slice(0, 5)).toEqual(["reading 0/2", "reading 0/2 chờ slack", "reading 0/2", "reading 1/2", "summarizing 0/1"]);
    expect(steps).toContain("summarizing 0/2 chờ gateway");
    expect(steps.slice(-3)).toEqual(["summarizing 2/2", "merging 0/1", "xong"]);
    expect([at, latest().status, latest().ai.calls]).toEqual([8_000, "done", 4]);
    expect(lines.at(-1)).toContain("aiCalls=4 retried=1");
  });
});

describe("176 AC-11 huỷ", () => {
  it("có hiệu lực ngay: không gọi AI thêm, bỏ nội dung, giữ số đo; tạo memo mới được liền", async () => {
    let calls = 0;
    answer = async (r, signal) => (calls++ === 0 ? reply(r) : hang(signal));
    const id = await begin();
    await until(() => sent.length === 2);
    expect(runs.cancel(PHI, id)).toMatchObject({ ok: true, memo: { id, status: "cancelled", progress: null, finishedAt: expect.any(String) } });
    answer = async (r) => reply(r);
    const next = await begin();
    await finished();
    await until(() => (db.raw.prepare("SELECT COUNT(*) AS n FROM catchup_memo_ai_call WHERE memo_id = ?").get(id) as { n: number }).n === 2);
    expect(stored(id)).toEqual({ content: null, notes: [null, null] });
    expect([latest().id, latest().status]).toEqual([next, "done"]);
    expect(lines).toContain(`[catchup] MEMO_CANCELLED user=7 memo=${id}`);
    expect(lines.filter((l) => l.includes("MEMO_FINISHED"))).toHaveLength(1);
  });

  it("huỷ trong lúc đọc Slack: không tin nào tới AI", async () => {
    const realHistory = slack.history.bind(slack);
    slack.history = async (...args) => {
      runs.cancel(PHI, latest().id);
      return realHistory(...args);
    };
    await begin();
    await new Promise((r) => setTimeout(r, 5));
    expect([latest().status, sent, slack.calls.filter((c) => c.channelId === "C21")]).toEqual(["cancelled", [], []]);
  });

  it("chỉ chủ memo huỷ được; memo đã xong thì memo_not_running", async () => {
    answer = (_r, signal) => hang(signal);
    const id = await begin();
    expect([runs.cancel(MAI, id), runs.cancel(PHI, 99)]).toEqual([{ ok: false, error: "memo_not_found" }, { ok: false, error: "memo_not_found" }]);
    expect(latest().status).toBe("running");
    runs.cancel(PHI, id);
    expect(runs.cancel(PHI, id)).toEqual({ ok: false, error: "memo_not_running" });
  });
});

describe("178 gỡ workspace", () => {
  /** Như `SourceSettings.removeWorkspace`: token và workspace mất trước, rồi mới dừng memo. */
  const removeWorkspace = (id: number) => {
    connected.delete(id);
    listed = listed.filter((w) => w !== id);
    runs.stopIn(id);
  };

  it("AC-3 dừng memo đang chạy của bất kỳ ai có channel ở đó: cắt AI, bỏ nội dung, giữ số đo, ghi lý do, báo đúng chủ; memo mới tạo được liền", async () => {
    let calls = 0;
    answer = async (r, signal) => (calls++ === 0 ? reply(r) : hang(signal));
    const id = await begin({}, MAI);
    await until(() => sent.length === 2);
    expect([1, 2, 3].map((w) => runs.isRunningIn(w))).toEqual([true, true, false]);
    signalled = [];
    removeWorkspace(2);
    expect(signalled).toEqual([[[CATCHUP_MEMO_TOPIC], MAI]]);
    expect(runs.isRunningIn(1)).toBe(false);
    expect(runs.latest(MAI)).toMatchObject({ busy: false, memo: { id, status: "cancelled", reason: "workspace_removed", progress: null, finishedAt: expect.any(String), channels: [{ workspaceRemoved: false }, { workspaceRemoved: true }] } });
    await until(() => (db.raw.prepare("SELECT COUNT(*) AS n FROM catchup_memo_ai_call WHERE memo_id = ?").get(id) as { n: number }).n === 2);
    expect(stored(id)).toEqual({ content: null, notes: [null, null] });
    expect(lines.slice(1)).toEqual([`[catchup] MEMO_STOPPED user=8 memo=${id} cause=workspace_removed workspace=2`]);
    selection = { ok: true, selection: { channels: [picked(1, "C11")], from: FROM, to: FROM } };
    answer = async (r) => reply(r);
    await begin({ channels: [{ workspaceId: 1, channelId: "C11" }] });
    await finished();
    expect(latest().status).toBe("done");
  });

  it("AC-3 memo không có channel ở workspace đó thì chạy tiếp", async () => {
    selection = { ok: true, selection: { channels: [picked(1, "C11")], from: FROM, to: FROM } };
    await begin({ channels: [{ workspaceId: 1, channelId: "C11" }] });
    removeWorkspace(2);
    await finished();
    expect(latest()).toMatchObject({ status: "done", reason: null });
  });

  it("AC-3 gỡ trong lúc memo còn ở bước kiểm: không tạo memo, không đọc tin", async () => {
    verify = () => (removeWorkspace(2), { kind: "ok" });
    expect(await runs.start(PHI, input())).toEqual({ ok: false, error: "selection_invalid", problem: { reason: "workspace_not_found", workspaceId: 2 } });
    expect([slack.calls, runs.latest(PHI)]).toEqual([[], { memo: null, busy: false, aiUnavailable: null }]);
  });

  it("AC-3 DB lỗi lúc đánh dấu: vẫn dừng, không ném; đọc ra là gián đoạn", async () => {
    answer = (_r, signal) => hang(signal);
    const id = await begin();
    await until(() => sent.length === 2);
    db.raw.exec("CREATE TRIGGER hong BEFORE UPDATE ON catchup_memo BEGIN SELECT RAISE(ABORT, 'hong'); END");
    removeWorkspace(1);
    expect(lines).toContain("[catchup] FAIL op=memo_stop sqliteCode=1");
    expect(latest()).toMatchObject({ id, status: "interrupted", progress: null });
  });

  it("AC-4 memo cũ giữ nguyên nội dung, có nhãn ở channel của workspace đã gỡ; chủ vẫn xoá được", async () => {
    const id = await begin();
    await finished();
    const before = runs.read(PHI, id)!;
    expect(before.memo.channels.map((c) => c.workspaceRemoved)).toEqual([false, false]);
    removeWorkspace(1);
    const after = runs.read(PHI, id)!;
    expect(after.detail).toEqual(before.detail);
    expect([after.memo.status, after.memo.channels.map((c) => [c.workspaceName, c.workspaceRemoved])]).toEqual(["done", [["W1", true], ["W2", false]]]);
    expect(runs.list(PHI)).toEqual([after.memo]);
    expect(runs.delete(PHI, id)).toEqual({ ok: true });
  });
});

describe("176 AC-12 app tắt giữa chừng", () => {
  it("tắt có thứ tự: dừng gọi AI, gián đoạn, không đụng DB đã đóng, không nhận memo mới", async () => {
    let cut = false;
    answer = async (_r, signal) => {
      const r = await hang(signal);
      cut = true;
      return r;
    };
    const id = await begin();
    await until(() => sent.length === 2);
    runs.stop();
    expect(latest()).toMatchObject({ id, status: "interrupted", progress: null });
    db.close();
    await until(() => cut);
    await new Promise((r) => setTimeout(r, 5));
    expect(lines.filter((l) => l.includes("FAIL"))).toEqual([]);
    expect(await runs.start(PHI, input())).toEqual({ ok: false, error: "memo_running" });
  });

  it("app chết giữa chừng: lần chạy sau đọc ra là gián đoạn ngay cả khi chưa dọn, recover ghi lại, memo mới tạo được", async () => {
    answer = (_r, signal) => hang(signal);
    const id = await begin();
    runs = build();
    expect(latest()).toMatchObject({ id, status: "interrupted", finishedAt: null, progress: null });
    expect(runs.cancel(PHI, id)).toEqual({ ok: false, error: "memo_not_running" });
    runs.recover();
    expect(latest()).toMatchObject({ id, status: "interrupted", finishedAt: expect.any(String) });
    expect(lines).toContain("[catchup] MEMOS_INTERRUPTED count=1");
    answer = async (r) => reply(r);
    await begin();
    await finished();
    expect(latest().status).toBe("done");
  });

  it("DB lỗi lúc dọn: không ném", () => {
    db.raw.exec("DROP TABLE catchup_memo");
    runs.recover();
    expect(lines).toEqual(["[catchup] FAIL op=memo_recover sqliteCode=1"]);
  });
});

describe("177 đọc, liệt kê, xoá memo", () => {
  it("AC-2, AC-3 đọc memo đã xong; danh sách mới nhất trước, không kèm nội dung", async () => {
    const first = await begin();
    await finished();
    const second = await begin();
    await finished();
    expect(runs.list(PHI).map((m) => [m.id, m.status])).toEqual([[second, "done"], [first, "done"]]);
    expect(JSON.stringify(runs.list(PHI))).not.toContain("Memo:");
    expect(runs.read(PHI, first)).toMatchObject({
      memo: { id: first, status: "done" },
      detail: { merge: { status: "done" }, items: [{ pointCodes: ["ch1-p1"] }, { pointCodes: ["ch2-p1"] }], points: [{ code: "ch1-p1", sources: [{ inThread: false }] }, { code: "ch2-p1" }], droppedPoints: [] },
    });
  });

  it("AC-4 memo của người khác như không tồn tại: không thấy, không đọc, không xoá", async () => {
    const id = await begin();
    expect(runs.delete(MAI, id)).toEqual({ ok: false, error: "memo_not_found" });
    await finished();
    expect([runs.list(MAI), runs.read(MAI, id), runs.delete(MAI, id)]).toEqual([[], null, { ok: false, error: "memo_not_found" }]);
    expect(latest().id).toBe(id);
  });

  it("AC-5 đang chạy thì phải huỷ trước; xoá memo vừa huỷ khi lần gọi AI chưa dừng hẳn thì không để lại hàng nào", async () => {
    let cut = false;
    answer = async (_r, signal) => {
      const r = await hang(signal);
      cut = true;
      return r;
    };
    const id = await begin();
    await until(() => sent.length === 2);
    expect(runs.read(PHI, id)).toMatchObject({ memo: { status: "running" }, detail: null });
    expect(runs.delete(PHI, id)).toEqual({ ok: false, error: "memo_running" });
    runs.cancel(PHI, id);
    expect(runs.read(PHI, id)).toMatchObject({ memo: { status: "cancelled" }, detail: null });
    expect(runs.delete(PHI, id)).toEqual({ ok: true });
    await until(() => cut);
    await new Promise((r) => setTimeout(r, 5));
    expect([dump(), runs.list(PHI), runs.latest(PHI)]).toEqual(["[[],[],[]]", [], { memo: null, busy: false, aiUnavailable: null }]);
    expect(lines).toContain(`[catchup] MEMO_DELETED user=7 memo=${id}`);
    expect(lines.filter((l) => l.includes("FAIL"))).toEqual([]);
  });

  it("AC-5 memo dở của lần chạy trước (hàng còn running) xoá được ngay", async () => {
    answer = (_r, signal) => hang(signal);
    const id = await begin();
    runs = build();
    expect([runs.delete(PHI, id), runs.delete(PHI, id)]).toEqual([{ ok: true }, { ok: false, error: "memo_not_found" }]);
  });
});
