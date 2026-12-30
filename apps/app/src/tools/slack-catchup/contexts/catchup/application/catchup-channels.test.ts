import { beforeEach, describe, expect, it } from "vitest";
import type { SealedSecret } from "../../../../../shared/ports/secret-cipher.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { SlackCallFailure, SlackChannel, SlackGateway } from "../../../shared/ports/slack-gateway.port.ts";
import { FakeSlackGateway, type FakeSlackWorkspace } from "../../../test-harness/fake-slack-gateway.ts";
import type { AllowedWorkspace } from "../domain/allowed-workspace.ts";
import { parseSlackUserToken } from "../domain/slack-user-token.ts";
import { parseSlackAllowedDomain } from "../domain/slack-workspace.ts";
import { CatchupChannels, CHANNEL_LIST_DEADLINE_MS, type CatchupChannelsDeps } from "./catchup-channels.ts";
import { MAX_CHANNEL_LIST_PAGES } from "./list-channels.ts";
import type { SlackCredential, SlackCredentialResult } from "./slack-credentials.ts";

const PHI = 7;
// Token giả, chỉ dùng trong test.
const tokenOf = (n: number) => `xoxp-test-workspace-${n}-000000000000000000`;
const ch = (id: string, name: string, over: Partial<SlackChannel> = {}) => ({ id, name, isPrivate: false, isOrgShared: false, isExtShared: false, ...over, roots: [] });
const fakeWorkspace = (n: number, ...channels: FakeSlackWorkspace["channels"]): FakeSlackWorkspace => ({
  token: tokenOf(n),
  auth: { url: null, teamId: null, userId: null, enterpriseId: null, isEnterpriseInstall: false },
  scopes: [],
  channels,
});
const allowed = (id: number): AllowedWorkspace => ({ id, name: `W${id}`, host: parseSlackAllowedDomain(`w${id}`)!, addedAt: "" });
const credential = (userId: number, n: number): SlackCredential => {
  const parsed = parseSlackUserToken(tokenOf(n));
  if (!parsed.ok) throw new Error("token giả sai dạng");
  return { ok: true, userId, workspace: allowed(n), token: parsed.token, slackUserId: "U", ref: "ref" as SealedSecret };
};
const SHARED = ch("C9", "chung", { isOrgShared: true });

let slack: FakeSlackGateway;
let results: Map<number, SlackCredentialResult>;
let reported: Array<[number, SlackCallFailure]>;
let askedFor: number[];
let lines: string[];
let waits: number[];
let at: number;
const clock = new ControllableClock();

function build(over: Partial<CatchupChannelsDeps> = {}): CatchupChannels {
  return new CatchupChannels({
    credentials: {
      forUser: (userId, id) => {
        askedFor.push(userId);
        return results.get(id) ?? { ok: false, reason: "not_connected" };
      },
      reportFailure: (c, failure) => void reported.push([c.workspace.id, failure]),
    },
    workspaces: { list: () => [allowed(1), allowed(2), allowed(3)] },
    slack,
    clock,
    wait: async (ms) => {
      waits.push(ms);
      at += ms;
    },
    now: () => at,
    log: (l) => void lines.push(l),
    ...over,
  });
}

beforeEach(() => {
  slack = new FakeSlackGateway(fakeWorkspace(1, ch("C1", "beta"), ch("C2", "alpha"), SHARED), fakeWorkspace(2, SHARED, ch("C3", "gamma")));
  results = new Map([[1, credential(PHI, 1)], [2, credential(PHI, 2)]]);
  [reported, askedFor, lines, waits, at] = [[], [], [], [], 0];
  clock.set("2026-12-24T18:00:00.000Z"); // 01:00 ngày 25 giờ VN
});

describe("175 AC-1, AC-2 danh sách channel", () => {
  it("mọi trang của mọi workspace đã kết nối, gộp và bỏ trùng; workspace chưa kết nối vẫn được nêu; hạn mức theo ngày VN", async () => {
    const view = await build().list(PHI);
    expect(view.sources).toEqual([
      { workspaceId: 1, name: "W1", state: "ready" },
      { workspaceId: 2, name: "W2", state: "ready" },
      { workspaceId: 3, name: "W3", state: "not_connected" },
    ]);
    expect(view.channels.map((c) => [c.name, c.workspaceId, c.alsoInWorkspaceIds])).toEqual([["alpha", 1, []], ["beta", 1, []], ["chung", 1, [2]], ["gamma", 2, []]]);
    expect(view.limits).toEqual({ maxChannels: 5, maxRangeDays: 60, today: "2026-12-25" });
    expect([...new Set(slack.calls.map((c) => c.method))]).toEqual(["users.conversations"]);
    expect([[...new Set(askedFor)], lines]).toEqual([[PHI], []]);
  });

  it("chưa có workspace nào, hoặc workspace vừa bị xoá trong lúc đọc: không nêu", async () => {
    expect(await build({ workspaces: { list: () => [] } }).list(PHI)).toMatchObject({ sources: [], channels: [] });
    results.set(2, { ok: false, reason: "workspace_not_found" });
    expect((await build().list(PHI)).sources.map((s) => s.workspaceId)).toEqual([1, 3]);
  });
});

describe("175 AC-4 một workspace hỏng", () => {
  /** Chỉ workspace 2 trả lỗi này (mọi lần gọi). */
  const failing = (failure: SlackCallFailure): Pick<SlackGateway, "listMyChannels"> => ({
    listMyChannels: async (token, cursor, opts) => (token === tokenOf(2) ? { ok: false, failure } : slack.listMyChannels(token, cursor, opts)),
  });
  const second = async (failure: SlackCallFailure) => {
    const view = await build({ slack: failing(failure) }).list(PHI);
    expect(view.channels.map((c) => c.name)).toEqual(["alpha", "beta", "chung"]);
    return view.sources[1];
  };

  it("token bị Slack từ chối: báo cho kết nối, nguồn thành cần nhập lại", async () => {
    expect(await second({ kind: "slack_error", code: "token_revoked" })).toEqual({ workspaceId: 2, name: "W2", state: "needs_reentry" });
    expect(reported).toEqual([[2, { kind: "slack_error", code: "token_revoked" }]]);
  });

  it("kết nối đã ở trạng thái cần nhập lại: không gọi Slack cho workspace đó", async () => {
    results.set(2, { ok: false, reason: "needs_reentry" });
    expect((await build().list(PHI)).sources[1]).toEqual({ workspaceId: 2, name: "W2", state: "needs_reentry" });
    expect(slack.calls).toHaveLength(2);
  });

  it("mạng hỏng, lỗi khác của Slack: nêu lý do, log chỉ có mã và id", async () => {
    expect(await second({ kind: "unreachable", reason: "dns" })).toMatchObject({ state: "failed", reason: "slack_unreachable" });
    expect(await second({ kind: "slack_error", code: "missing_scope" })).toMatchObject({ state: "failed", reason: "slack_error" });
    expect(lines).toEqual(["[catchup] CHANNELS_FAILED user=7 workspace=2 reason=slack_unreachable", "[catchup] CHANNELS_FAILED user=7 workspace=2 reason=slack_error"]);
  });

  it("bị giới hạn tần suất: chờ được trong trần thì chờ, không thì trả ngay kèm số giây", async () => {
    expect(await second({ kind: "rate_limited", retryAfterSec: 45 })).toMatchObject({ state: "failed", reason: "slack_rate_limited", retryAfterSec: 45 });
    expect(waits).toEqual([]);
    slack.failNext({ kind: "rate_limited", retryAfterSec: 2 });
    expect((await build().list(PHI)).sources.map((s) => s.state)).toEqual(["ready", "ready", "not_connected"]);
    expect(waits).toEqual([2_000]);
  });

  it("quá trần thời gian; quá nhiều trang: không trả danh sách dở", async () => {
    const endless = (perCallMs: number): Pick<SlackGateway, "listMyChannels"> => ({
      listMyChannels: async () => {
        at += perCallMs;
        return { ok: true, value: { items: [ch("C1", "a")], nextCursor: "tiep", hasMore: true } };
      },
    });
    results.delete(2);
    expect(await build({ slack: endless(CHANNEL_LIST_DEADLINE_MS / 4) }).list(PHI)).toMatchObject({ sources: [{ state: "failed", reason: "timeout" }, {}, {}], channels: [] });
    at = 0;
    const errors: unknown[] = [];
    await build({ slack: endless(CHANNEL_LIST_DEADLINE_MS / MAX_CHANNEL_LIST_PAGES / 2), errors: { report: (e) => void errors.push(e) } }).list(PHI);
    expect(errors[0]).toEqual({ kind: "system", tool: "slack-catchup", code: "channel_list_failed", detail: "too_many_channels", userId: PHI }); // 221: giới hạn của app
    at = 0;
    expect(await build({ slack: endless(CHANNEL_LIST_DEADLINE_MS / MAX_CHANNEL_LIST_PAGES / 2) }).list(PHI)).toMatchObject({ sources: [{ state: "failed", reason: "too_many_channels" }, {}, {}], channels: [] });
  });

  it("người dùng đóng trang: không gọi Slack, không log", async () => {
    await build().list(PHI, { signal: AbortSignal.abort() });
    expect([slack.calls, lines]).toEqual([[], []]);
  });
});

describe("175 AC-5 … AC-7 kiểm lựa chọn", () => {
  const input = (channels: Array<[number, string]>, from = "2026-12-01", to = "2026-12-07") => ({ channels: channels.map(([workspaceId, channelId]) => ({ workspaceId, channelId })), from, to });

  it("đạt: chỉ hỏi workspace được chọn, trả channel thật; hôm nay theo giờ VN", async () => {
    const r = await build().checkSelection(PHI, input([[2, "C3"], [2, "C9"]], "2026-12-25", "2026-12-25"));
    expect(r).toMatchObject({ ok: true, selection: { channels: [{ workspaceId: 2, channelId: "C3", name: "gamma" }, { workspaceId: 2, channelId: "C9" }], from: "2026-12-25", to: "2026-12-25" } });
    expect(slack.calls).toHaveLength(1);
  });

  it("sai số channel hay ngày, workspace lạ: không gọi Slack, không đọc token", async () => {
    const c = build();
    expect(await c.checkSelection(PHI, input([]))).toEqual({ ok: false, problem: { reason: "no_channel" } });
    expect(await c.checkSelection(PHI, input([[1, "C1"]], "2026-12-26", "2026-12-26"))).toEqual({ ok: false, problem: { reason: "date_in_future" } });
    expect(await c.checkSelection(PHI, input([[1, "C1"], [9, "C1"]]))).toEqual({ ok: false, problem: { reason: "workspace_not_found", workspaceId: 9 } });
    expect([slack.calls, askedFor]).toEqual([[], []]);
  });

  it("176 AC-3 channel chung với tổ chức khác, hoặc Slack không nói rõ: vẫn có trong danh sách, không chọn được để tạo memo", async () => {
    slack = new FakeSlackGateway(fakeWorkspace(1, ch("C1", "beta"), ch("C5", "doi-tac", { isExtShared: true }), ch("C6", "khong-ro", { isExtShared: null })), fakeWorkspace(2));
    const c = build();
    expect((await c.list(PHI)).channels.map((x) => [x.channelId, x.isExternal])).toEqual([["C1", false], ["C5", true], ["C6", null]]);
    expect(await c.checkSelection(PHI, input([[1, "C1"], [1, "C5"]]))).toEqual({ ok: false, problem: { reason: "channel_external", workspaceId: 1, channelId: "C5" } });
    expect(await c.checkSelection(PHI, input([[1, "C6"]]))).toEqual({ ok: false, problem: { reason: "channel_sharing_unknown", workspaceId: 1, channelId: "C6" } });
  });

  it("channel không thuộc token; channel dùng chung chọn hai lần; workspace chưa đọc được", async () => {
    const c = build();
    expect(await c.checkSelection(PHI, input([[1, "C3"]]))).toEqual({ ok: false, problem: { reason: "channel_not_member", workspaceId: 1, channelId: "C3" } });
    expect(await c.checkSelection(PHI, input([[1, "C9"], [2, "C9"]]))).toEqual({ ok: false, problem: { reason: "channel_duplicate", workspaceId: 2, channelId: "C9" } });
    expect(await c.checkSelection(PHI, input([[1, "C1"], [3, "C1"]]))).toEqual({ ok: false, problem: { reason: "workspace_unavailable", workspaceId: 3, source: { state: "not_connected" } } });
    results.set(1, { ok: false, reason: "workspace_not_found" });
    expect(await c.checkSelection(PHI, input([[1, "C1"]]))).toEqual({ ok: false, problem: { reason: "workspace_not_found", workspaceId: 1 } });
  });
});
