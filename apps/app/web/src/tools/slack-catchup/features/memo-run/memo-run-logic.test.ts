import { describe, expect, it } from "vitest";
import { memoReason, memoStatusLabel, partialFollowUp } from "../../shared/memo-labels.ts";
import { periodLine, vnDateTime } from "../../shared/format.ts";
import {
  aiNoticeView,
  channelRead,
  mergeWritten,
  parseCallNamesInput,
  parseLatest,
  parseStart,
  rerunDraft,
  resultView,
  settleRejected,
  slackCheckView,
  startBody,
  usageLines,
  type CurrentSelection,
  type Latest,
  type Memo,
  type MemoChannel,
} from "./memo-run-logic.ts";

const channel = (patch: Partial<MemoChannel> = {}): MemoChannel => ({
  workspaceId: 1,
  workspaceName: "Dự án A",
  channelId: "C1",
  name: "du-an-a",
  isPrivate: false,
  read: "ok",
  workspaceRemoved: false,
  ...patch,
});
const memo = (patch: Partial<Memo> = {}): Memo => ({
  id: 7,
  status: "done",
  reason: null,
  from: "2026-11-24",
  to: "2026-11-25",
  callNames: ["Nam-san"],
  createdAt: "2026-12-01T02:05:00.000Z",
  channels: [channel()],
  progress: null,
  ai: { calls: 2, inputTokens: 1200, outputTokens: 30 },
  ...patch,
});
const untouched: CurrentSelection = { selected: [], from: "", to: "2026-12-01", toUntouched: true, callNames: "" };
const messages = (m: Memo) => resultView(m)?.lines.map((l) => l.message) ?? [];

describe("AC-15 cách gọi", () => {
  it("tách theo ba loại dấu phẩy, bỏ khoảng trắng thừa, mục trống và mục trùng", () => {
    expect(parseCallNamesInput("  anh  Nam ,, Nam-san、anh Nam，  ")).toEqual({ ok: true, names: ["anh Nam", "Nam-san"] });
    expect(parseCallNamesInput("")).toEqual({ ok: true, names: [] });
    expect(parseCallNamesInput("a, a, b, c, d, e")).toMatchObject({ ok: true });
  });

  it("quá 5 cách hoặc quá 40 ký tự thì câu riêng", () => {
    expect(parseCallNamesInput("a1,a2,a3,a4,a5,a6")).toMatchObject({ error: "too_many", message: "Bạn đang nhập 6 cách. Chỉ dùng được tối đa 5, bỏ bớt rồi thử lại." });
    expect(parseCallNamesInput("x".repeat(40))).toMatchObject({ ok: true });
    expect(parseCallNamesInput("Nguyễn Văn Nam phòng phát triển số một hai")).toMatchObject({
      error: "too_long",
      message: "“Nguyễn Văn Nam phòng…” dài quá 40 ký tự. Rút ngắn rồi thử lại.",
    });
  });
});

describe("AC-24 memo cũ → lựa chọn", () => {
  const old = memo({ status: "partial", channels: [channel(), channel({ workspaceId: 2, workspaceName: "Dự án B", channelId: "C2", name: "du-an-b", isPrivate: true })] });

  it("đúng channel, ngày, cách gọi; thân gửi đúng bốn khoá", () => {
    const draft = rerunDraft(old, untouched)!;
    expect(draft).toMatchObject({ mode: "rerun", from: "2026-11-24", to: "2026-11-25", callNames: ["Nam-san"], replaces: false, removed: [] });
    expect(startBody(draft)).toEqual({
      channels: [{ workspaceId: 1, channelId: "C1" }, { workspaceId: 2, channelId: "C2" }],
      from: "2026-11-24",
      to: "2026-11-25",
      callNames: ["Nam-san"],
    });
  });

  it("lựa chọn đang có khác thì báo sẽ bị thay; giống thì không", () => {
    const same = { selected: [{ workspaceId: 2, channelId: "C2" }, { workspaceId: 1, channelId: "C1" }], from: "2026-11-24", to: "2026-11-25", toUntouched: false, callNames: " Nam-san," };
    expect(rerunDraft(old, same)!.replaces).toBe(false);
    expect(rerunDraft(old, { ...same, from: "2026-11-20" })!.replaces).toBe(true);
    expect(rerunDraft(old, { ...same, callNames: "" })!.replaces).toBe(true);
    expect(rerunDraft(old, { ...untouched, callNames: "anh" })!.replaces).toBe(true);
  });

  it("bỏ channel của workspace đã gỡ; không còn channel nào thì không chạy lại được", () => {
    const gone = channel({ workspaceId: 2, workspaceName: "Dự án B", channelId: "C2", name: "du-an-b", workspaceRemoved: true });
    expect(rerunDraft(memo({ status: "cancelled", channels: [channel(), gone] }), untouched)).toMatchObject({ channels: [{ channelId: "C1" }], removed: ["#du-an-b · Dự án B"] });
    expect(rerunDraft(memo({ status: "interrupted", channels: [gone] }), untouched)).toBeNull();
    expect(messages(memo({ status: "interrupted", channels: [gone] }))[0]).not.toContain("Chạy lại");
  });
});

describe("AC-22 kết quả theo trạng thái, reason, read", () => {
  it("nhãn", () => {
    expect(memoStatusLabel("done", null, 0).label).toBe("Không có tin");
    expect(memoStatusLabel("cancelled", "workspace_removed", 1).label).toBe("Đã dừng");
    expect(memoStatusLabel("cancelled", null, 1).label).toBe("Đã huỷ");
  });

  it("mọi reason có câu riêng, mã lạ có câu mặc định; link Key AI đúng năm mã", () => {
    const codes = [
      "no_channel_read", "summary_failed", "too_large", "internal", "key_rejected", "access_denied", "rate_limited", "timeout", "unreachable", "bad_output", "failed",
      "key_not_set", "key_needs_reentry", "shared_key_off", "base_url_not_set", "gateway_not_confirmed",
    ];
    for (const code of codes) expect(memoReason(code).message).not.toContain("Không rõ vì sao");
    expect(memoReason("moi_la").message).toContain("Không rõ vì sao");
    expect(codes.filter((c) => memoReason(c).link === "ai_key")).toEqual(["key_rejected", "access_denied", "key_not_set", "key_needs_reentry", "shared_key_off"]);
  });

  it("partial: thêm lần lượt những dòng đúng", () => {
    const read = [channel(), channel({ channelId: "C2", read: "slack_error" })];
    expect(messages(memo({ status: "partial", channels: read }))).toEqual(["Không đọc được 1 trên 2 channel. Memo không có tin nào của các channel đó."]);
    expect(messages(memo({ status: "partial" }))).toEqual(["Đọc được mọi channel, nhưng có vài phần tin AI chưa tóm được."]);
    expect(messages(memo({ status: "partial", reason: "key_rejected" }))[1]).toBe("Phần tin còn lại chưa được tóm.");
    expect(partialFollowUp("timeout")).toBe("Memo có thể thiếu ý hoặc chưa được ghép gọn.");
    expect(partialFollowUp("too_large")).toBeNull();
    expect(resultView(memo({ status: "partial", reason: "too_large" }))?.summary).toBe("Memo này chưa đủ: chưa ghép được các ý.");
  });

  it("mọi read khác ok có câu riêng; null và ok thì không", () => {
    const codes = ["not_connected", "needs_reentry", "workspace_not_found", "slack_unreachable", "slack_error", "slack_rate_limited", "timeout", "too_many_messages"];
    for (const read of codes) expect(channelRead(channel({ read }))?.message).not.toBe("Không đọc được channel này.");
    expect(channelRead(channel({ read: "moi_la" }))?.message).toBe("Không đọc được channel này.");
    expect([channelRead(channel({ read: null })), channelRead(channel())]).toEqual([null, null]);
    expect(codes.filter((read) => channelRead(channel({ read }))?.connect)).toEqual(["not_connected", "needs_reentry"]);
  });
});

describe("AC-23 đã dùng AI bao nhiêu", () => {
  const usage = (patch: Partial<Memo>) => usageLines(memo(patch)).join(" ");

  it("số không báo thì nói không có, không hiện 0", () => {
    expect(usage({})).toBe("Đã gọi AI 2 lần. AI báo đã dùng 1.200 token vào và 30 token ra.");
    expect(usage({ ai: { calls: 1, inputTokens: 5, outputTokens: null } })).toBe("Đã gọi AI 1 lần. AI báo đã dùng 5 token vào, không báo số token ra.");
    expect(usage({ ai: { calls: 1, inputTokens: null, outputTokens: 5 } })).toBe("Đã gọi AI 1 lần. AI báo đã dùng 5 token ra, không báo số token vào.");
    expect(usage({ status: "cancelled", ai: { calls: 1, inputTokens: null, outputTokens: null } })).toBe("Đã gọi AI 1 lần. AI không báo số token.");
    expect(usage({ status: "partial" })).toContain("Lần gọi bị lỗi có thể chưa có trong số này.");
  });

  it("chưa gọi lần nào, hoặc app không ghi được", () => {
    const none = { calls: 0, inputTokens: null, outputTokens: null };
    expect(usage({ status: "cancelled", ai: none })).toBe("Chưa gọi AI lần nào.");
    expect(usage({ status: "failed", reason: "no_channel_read", ai: none })).toBe("");
    expect(usage({ status: "done", ai: none })).toBe("");
    for (const patch of [{ status: "interrupted" as const }, { status: "failed" as const, reason: "internal" }])
      expect(usage({ ...patch, ai: none })).toBe("Có thể đã tốn token AI mà Bridge Tools không ghi lại được.");
  });
});

describe("AC-14, AC-18 lý do và lối đi", () => {
  it("link tới trang chỉ admin chỉ cho admin", () => {
    for (const reason of ["base_url_not_set", "base_url_needs_reentry", "gateway_not_confirmed", "gateway_changed"]) {
      expect(aiNoticeView(reason, true).link).not.toBeNull();
      expect(aiNoticeView(reason, false)).toMatchObject({ link: null });
      expect(aiNoticeView(reason, false).message.toLowerCase()).toContain("báo admin");
    }
    for (const reason of ["key_not_set", "key_needs_reentry", "shared_key_off"]) expect(aiNoticeView(reason, false).link).toBe("ai_key");
    expect(aiNoticeView("moi_la", true)).toMatchObject({ title: "AI chưa dùng được", link: null });
  });

  it("Slack: phải xem lại kết nối hay tạm lỗi", () => {
    for (const reason of ["token_rejected", "scope_missing", "scope_excess", "org_wide_token", "workspace_mismatch", "enterprise_mismatch"])
      expect(slackCheckView({ reason, retryAfterSec: null }).kind).toBe("connection");
    for (const reason of ["slack_unreachable", "slack_error", "slack_rate_limited", "moi_la"])
      expect(slackCheckView({ reason, retryAfterSec: null }).kind).toBe("temporary");
    expect(slackCheckView({ reason: "slack_rate_limited", retryAfterSec: null }).message).toContain("Chờ một lát");
  });

  it("response lạ của POST là failed", () => {
    expect(parseStart(500, { error: "internal" })).toEqual({ kind: "failed" });
    expect(parseStart(202, {})).toEqual({ kind: "failed" });
    expect(parseStart(400, { error: "invalid_input" })).toEqual({ kind: "failed" });
    expect(parseStart(409, { error: "memo_running" })).toEqual({ kind: "memo_running" });
    expect(parseStart(409, { error: "request_closed" })).toEqual({ kind: "failed" });
  });
});

describe("đọc và ghép response", () => {
  it("sai dạng là không đọc được", () => {
    expect(parseLatest({ memo: null, busy: false, aiUnavailable: null })).toEqual({ memo: null, busy: false, aiUnavailable: null });
    expect(parseLatest({ memo: { id: 1 }, busy: false })).toBeNull();
    expect(parseLatest({})).toBeNull();
  });

  it("response của lần ghi về muộn không đè trạng thái mới hơn", () => {
    const done = { memo: memo(), busy: false, aiUnavailable: null };
    expect(mergeWritten(done, memo({ status: "running" }))).toBe(done);
    expect(mergeWritten(done, memo({ id: 6, status: "cancelled" }))).toBe(done);
    expect(mergeWritten(done, memo({ id: 8, status: "running" })).memo?.id).toBe(8);
    expect(mergeWritten(undefined, memo()).memo?.id).toBe(7);
  });

  it("kỳ và giờ Việt Nam cố định", () => {
    expect(periodLine("2026-11-24", "2026-11-25")).toBe("24/11/2026 – 25/11/2026 (2 ngày)");
    expect(vnDateTime("2026-11-30T17:05:00.000Z")).toEqual({ time: "00:05", date: "01/12/2026" });
  });
});

describe("đọc lại sau một lần gửi không tạo được (AC-18)", () => {
  const failed = { kind: "failed" } as const;
  const taken = { kind: "memo_running" } as const;
  const latest = (patch: Partial<Latest> = {}): Latest => ({ memo: null, busy: false, aiUnavailable: null, ...patch });
  const running = latest({ memo: memo({ status: "running" }) });
  const done = latest({ memo: memo({ id: 8, status: "done" }) });
  const before = latest({ memo: memo({ id: 7 }) });

  it("memo của mình còn chạy: coi như đã tạo, kể cả khi chưa có bản đọc trước", () => {
    expect(settleRejected(failed, running, undefined)).toEqual({ kind: "created" });
    expect(settleRejected(taken, running, before)).toEqual({ kind: "created" });
  });

  it("mất câu trả lời mà memo đã xong: id lớn hơn bản trước là đã tạo", () => {
    expect(settleRejected(failed, done, before)).toEqual({ kind: "created" });
    expect(settleRejected(failed, done, latest())).toEqual({ kind: "created" });
  });

  it("chưa có bản đọc trước, id nhỏ hơn hay bằng: vẫn là lỗi", () => {
    expect(settleRejected(failed, done, undefined)).toEqual(failed);
    expect(settleRejected(failed, latest({ memo: memo({ id: 6 }) }), before)).toEqual(failed);
    expect(settleRejected(failed, before, before)).toEqual(failed);
    expect(settleRejected(failed, latest(), before)).toEqual(failed);
  });

  it("memo_running: người khác đang chạy thì giữ nguyên; không ai chạy trên khung thì là yêu cầu khác của chính mình", () => {
    expect(settleRejected(taken, latest({ busy: true }), before)).toEqual(taken);
    expect(settleRejected(taken, done, before)).toEqual({ kind: "memo_running", own: true });
    expect(settleRejected(taken, latest(), undefined)).toEqual({ kind: "memo_running", own: true });
  });

  it("không đọc lại được hay bị từ chối vì lý do khác: giữ nguyên", () => {
    expect(settleRejected(taken, null, before)).toEqual(taken);
    expect(settleRejected(failed, null, before)).toEqual(failed);
    const ai = { kind: "ai_unavailable", reason: "key_not_set" } as const;
    expect(settleRejected(ai, running, before)).toEqual(ai);
  });
});
