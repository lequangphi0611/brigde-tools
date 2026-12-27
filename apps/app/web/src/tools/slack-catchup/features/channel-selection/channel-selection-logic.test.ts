import { describe, expect, it } from "vitest";
import {
  blockReasonOf,
  channelProblem,
  channelTitle,
  collapsedRangeLine,
  dayCount,
  filterChannels,
  findRow,
  focusAfterCheck,
  movesFocusAlways,
  parseChannelList,
  parseProblem,
  problemView,
  rangeLine,
  selectedInRow,
  selectedViews,
  sourceView,
  startOfRange,
  type Channel,
  type ChannelSource,
  selectionInputProblems,
  type Limits,
  type ProblemContext,
  type SelectedChannel,
  type SelectionProblem,
} from "./channel-selection-logic.ts";

const channel = (patch: Partial<Channel> = {}): Channel => ({
  workspaceId: 1,
  channelId: "C1",
  name: "du-an-a",
  isPrivate: false,
  isExternal: false,
  alsoInWorkspaceIds: [],
  ...patch,
});
const entry = (patch: Partial<SelectedChannel> = {}): SelectedChannel => ({ workspaceId: 1, channelId: "C1", name: "du-an-a", workspaceName: "Cũ", isPrivate: false, ...patch });
const sources: ChannelSource[] = [
  { workspaceId: 1, name: "Dự án A", state: "ready" },
  { workspaceId: 2, name: "Dự án B", state: "ready" },
  { workspaceId: 3, name: "Dự án C", state: "not_connected" },
];
const limits = { maxChannels: 5, maxRangeDays: 60, today: "2026-12-01" };

describe("175f đọc JSON", () => {
  const body = { sources: [{ workspaceId: 1, name: "A", state: "ready" }], channels: [channel()], limits };

  it("đúng dạng thì đọc được; thiếu limits hay channel hỏng là null", () => {
    expect(parseChannelList(body)).toEqual(body);
    expect(parseChannelList({ ...body, limits: {} })).toBeNull();
    expect(parseChannelList({ ...body, channels: [{ channelId: "C1" }] })).toBeNull();
  });

  it("lý do lạ của workspace là `unknown`, không chặn cả trang; cờ ngoài tổ chức lạ coi như chưa rõ", () => {
    const parsed = parseChannelList({
      ...body,
      sources: [
        { workspaceId: 1, name: "A", state: "failed", reason: "moi_la" },
        { workspaceId: 2, name: "B", state: "trang_thai_la" },
      ],
      channels: [{ ...channel(), isExternal: "co" }],
    });
    expect(parsed?.sources.map((s) => (s.state === "failed" ? s.reason : s.state))).toEqual(["unknown", "unknown"]);
    expect(parsed?.channels[0]?.isExternal).toBeNull();
  });

  it("`problem`: mã lạ hay thiếu trường là null", () => {
    expect(parseProblem({ reason: "no_channel" })).toEqual({ reason: "no_channel" });
    expect(parseProblem({ reason: "channel_external", workspaceId: 1 })).toBeNull();
    expect(parseProblem({ reason: "workspace_unavailable", workspaceId: 1, source: { state: "ready" } })).toBeNull();
    expect(parseProblem({ reason: "ma_la", workspaceId: 1, channelId: "C1" })).toBeNull();
  });
});

describe("175f AC-13 workspace chưa đọc được", () => {
  it("mỗi trạng thái một câu và một lối đi", () => {
    expect(sourceView({ state: "not_connected" })).toMatchObject({ label: "Chưa kết nối", exit: "connect" });
    expect(sourceView({ state: "needs_reentry" })).toMatchObject({ label: "Cần nhập lại", exit: "connect" });
    for (const reason of ["slack_unreachable", "slack_error", "slack_rate_limited", "timeout", "unknown"] as const) {
      expect(sourceView({ state: "failed", reason, retryAfterSec: null }).exit).toBe("reload");
    }
    expect(sourceView({ state: "failed", reason: "too_many_channels", retryAfterSec: null }).exit).toBe("none");
  });

  it("bị giới hạn mà Slack không nói số giây thì nói chờ một lát; mã lạ có câu chung", () => {
    expect(sourceView({ state: "failed", reason: "slack_rate_limited", retryAfterSec: null }).message).toContain("Chờ một lát rồi bấm");
    expect(sourceView({ state: "failed", reason: "slack_rate_limited", retryAfterSec: 45 }).message).toContain("Chờ 45 giây rồi bấm");
    expect(sourceView({ state: "failed", reason: "unknown", retryAfterSec: null }).message).toBe(
      "Chưa lấy được channel của workspace này. Bấm “Tải lại”; vẫn lỗi thì báo admin.",
    );
  });
});

describe("175f AC-14, AC-15 dòng channel và tìm theo tên", () => {
  it("chỉ `isExternal` = false chọn được", () => {
    expect(blockReasonOf(channel())).toBeNull();
    expect(blockReasonOf(channel({ isExternal: true }))).toBe("channel_external");
    expect(blockReasonOf(channel({ isExternal: null }))).toBe("channel_sharing_unknown");
  });

  it("channel không tên hiện mã", () => {
    expect(channelTitle(channel({ name: "" }))).toBe("Channel không có tên C1");
    expect(channelTitle(channel())).toBe("#du-an-a");
  });

  const names = ["du-an-a", "Đối-Tác", "開発-がいしゃ", "開発-かいしゃ", ""];
  const all = names.map((name, i) => channel({ channelId: `C${i}`, name }));
  const found = (query: string) => filterChannels(all, query).map((c) => c.name);

  it("không phân biệt hoa thường, dấu, `#` đầu; khoảng trắng như dấu gạch", () => {
    expect(found("  #Dự Án ")).toEqual(["du-an-a"]);
    expect(found("doi tac")).toEqual(["Đối-Tác"]);
    expect(found("AN-A")).toEqual(["du-an-a"]);
    expect(found("  # ")).toEqual(names);
    expect(found("khong co")).toEqual([]);
  });

  it("tên tiếng Nhật: tìm được, dấu âm đục không bị bỏ", () => {
    expect(found("開発")).toEqual(["開発-がいしゃ", "開発-かいしゃ"]);
    expect(found("がいしゃ")).toEqual(["開発-がいしゃ"]);
  });
});

describe("175f AC-19 ghép lựa chọn với danh sách", () => {
  const list = (channels: Channel[], s: ChannelSource[] = sources) => ({ channels, sources: s });
  const codes = (selected: SelectedChannel[], channels: Channel[], s?: ChannelSource[]) =>
    selectedViews(selected, list(channels, s)).map((v) => v.problem?.code ?? null);

  it("còn chọn được: không vấn đề, tên lấy theo danh sách mới", () => {
    const [view] = selectedViews([entry()], list([channel({ name: "doi-ten" })]));
    expect(view).toMatchObject({ title: "#doi-ten", workspaceName: "Dự án A", problem: null });
  });

  it("mất hoặc nay bị chặn: giữ tên lần thấy cuối", () => {
    expect(codes([entry()], [])).toEqual(["channel_not_member"]);
    expect(codes([entry()], [channel({ isExternal: true })])).toEqual(["channel_external"]);
    expect(codes([entry()], [channel({ isExternal: null })])).toEqual(["channel_sharing_unknown"]);
    expect(selectedViews([entry()], list([]))[0]?.title).toBe("#du-an-a");
  });

  it("workspace chưa đọc được hay bị gỡ", () => {
    const [waiting] = selectedViews([entry({ workspaceId: 3 })], list([]));
    expect(waiting?.problem).toMatchObject({ code: "source_unavailable", tone: "warning" });
    const [gone] = selectedViews([entry({ workspaceId: 9 })], list([]));
    expect(gone?.problem).toMatchObject({ code: "workspace_not_found", tone: "failed" });
    expect(gone?.workspaceName).toBe("Cũ");
  });

  const merged = channel({ alsoInWorkspaceIds: [2] });

  it("gộp vào dòng của workspace khác: vẫn là đã chọn, không báo mất", () => {
    expect(findRow([merged], { workspaceId: 2, channelId: "C1" })).toBe(merged);
    expect(selectedInRow([entry({ workspaceId: 2 })], merged)).toHaveLength(1);
    expect(codes([entry({ workspaceId: 2 })], [merged])).toEqual([null]);
  });

  it("hai mục nay cùng một dòng: báo trùng ở mục chọn sau", () => {
    expect(codes([entry({ workspaceId: 2 }), entry()], [merged])).toEqual([null, "channel_duplicate"]);
  });
});

describe("175f AC-17 ngày", () => {
  it("số ngày gồm cả hai đầu; thiếu hay ngược thì không có dòng ngày", () => {
    expect(dayCount("2026-11-24", "2026-12-02")).toBe(9);
    expect(dayCount("2026-12-02", "2026-11-24")).toBeNull();
    expect(dayCount("", "2026-11-24")).toBeNull();
    expect(rangeLine("2026-11-24", "2026-11-24")).toBe("24/11/2026 – 24/11/2026 (1 ngày)");
  });

  it("dòng ngày của thanh thu gọn", () => {
    expect(collapsedRangeLine("", "")).toBe("Chưa chọn ngày");
    expect(collapsedRangeLine("", "2026-11-24")).toBe("Chưa chọn từ ngày");
    expect(collapsedRangeLine("2026-11-24", "")).toBe("Chưa chọn đến ngày");
    expect(collapsedRangeLine("2026-11-24", "2026-11-28")).toBe("24/11/2026 – 28/11/2026 (5 ngày)");
    expect(collapsedRangeLine("2026-11-28", "2026-11-24")).toBe("28/11/2026 – 24/11/2026");
  });
});

describe("175f AC-18 mọi `reason` → câu và chỗ hiện", () => {
  const context: ProblemContext = { limits, from: "2026-11-24", to: "2026-11-28", selected: [entry({ workspaceId: 9, workspaceName: "Đã gỡ" })], sources };
  const view = (problem: SelectionProblem, patch: Partial<ProblemContext> = {}) => problemView(problem, { ...context, ...patch });

  it("sai chung nằm trong khung", () => {
    expect(view({ reason: "no_channel" })).toMatchObject({ place: "panel", code: "no_channel" });
    expect(view({ reason: "too_many_channels" })).toMatchObject({ place: "panel", message: "Chỉ chọn được tối đa 5 channel. Bỏ bớt rồi kiểm tra lại." });
    expect(view({ reason: "workspace_not_found", workspaceId: 9 })).toMatchObject({
      place: "panel",
      message: "Workspace “Đã gỡ” không còn trong danh sách được phép. Bỏ các channel của workspace này, hoặc hỏi admin.",
    });
  });

  it("sai ngày nằm ở phần ngày, đánh dấu đúng ô", () => {
    const at = (problem: SelectionProblem, patch?: Partial<ProblemContext>) => {
      const v = view(problem, patch);
      return v.place === "range" ? [v.message, v.invalid.from, v.invalid.to] : v.place;
    };
    expect(at({ reason: "bad_date" }, { from: "" })).toEqual(["Chưa chọn từ ngày.", true, false]);
    expect(at({ reason: "bad_date" }, { to: "" })).toEqual(["Chưa chọn đến ngày.", false, true]);
    expect(at({ reason: "bad_date" }, { from: "", to: "" })).toEqual(["Chưa chọn từ ngày và đến ngày.", true, true]);
    expect(at({ reason: "bad_date" })).toEqual(["Ngày không hợp lệ. Chọn lại từ ngày và đến ngày.", true, true]);
    expect(at({ reason: "from_after_to" })).toEqual(["Từ ngày đang sau đến ngày. Sửa lại một trong hai.", true, true]);
    expect(at({ reason: "range_too_long" })).toEqual(["Khoảng ngày dài hơn 60 ngày. Chọn khoảng ngắn hơn.", true, true]);
    expect(at({ reason: "date_in_future" })).toEqual(["Đến ngày đang sau hôm nay. Chọn hôm nay hoặc ngày trước đó.", false, true]);
  });

  it("sai một channel nằm ở đúng channel", () => {
    for (const reason of ["channel_not_member", "channel_external", "channel_sharing_unknown", "channel_duplicate"] as const) {
      expect(view({ reason, workspaceId: 1, channelId: "C1" })).toEqual({ place: "channel", key: "1:C1", problem: channelProblem(reason, "Dự án A") });
    }
  });

  it("workspace chưa đọc được: nêu tên, kèm trạng thái", () => {
    const source = { state: "needs_reentry" } as const;
    expect(view({ reason: "workspace_unavailable", workspaceId: 2, source })).toEqual({
      place: "workspace",
      code: "workspace_unavailable",
      workspaceId: 2,
      name: "Dự án B",
      source,
    });
  });
});

describe("focus sau khi kiểm", () => {
  it("server báo sai channel: không giật focus, khác với người dùng tự bỏ channel", () => {
    const request = focusAfterCheck({ place: "channel", key: "1:C1", problem: channelProblem("channel_not_member", "Dự án A") });
    expect(request).toEqual({ kind: "problem", key: "1:C1" });
    expect(movesFocusAlways(request)).toBe(false);
    expect(movesFocusAlways({ kind: "remove", key: "1:C1" })).toBe(true);
  });

  it("lỗi ngày về ô sai đầu tiên, còn lại về nút kiểm, đều không giật focus", () => {
    const range = { place: "range", code: "bad_date", message: "" } as const;
    expect(focusAfterCheck({ ...range, invalid: { from: true, to: true } })).toEqual({ kind: "from" });
    expect(focusAfterCheck({ ...range, invalid: { from: false, to: true } })).toEqual({ kind: "to" });
    expect(focusAfterCheck(null)).toEqual({ kind: "check" });
    expect(movesFocusAlways({ kind: "check" })).toBe(false);
  });
});

describe("176f AC-16 kiểm trước khi mở hộp xác nhận", () => {
  const max: Limits = { maxChannels: 5, maxRangeDays: 31, today: "2026-12-01" };
  const reasons = (count: number, from: string, to: string) => selectionInputProblems({ count, from, to }, max).map((p) => p.reason);

  it("đủ thì không lỗi; nhiều lỗi thì channel trước, ngày sau", () => {
    expect(reasons(1, "2026-11-24", "2026-11-25")).toEqual([]);
    expect(reasons(0, "", "2026-11-25")).toEqual(["no_channel", "bad_date"]);
    expect(reasons(6, "2026-11-26", "2026-11-25")).toEqual(["too_many_channels", "from_after_to"]);
    expect(reasons(1, "2026-10-01", "2026-11-25")).toEqual(["range_too_long"]);
    expect(reasons(1, "2026-11-24", "2026-12-02")).toEqual(["date_in_future"]);
  });
});

describe("192 AC-27 chọn nhanh khoảng ngày", () => {
  it("gồm cả hai đầu, qua tháng; ngày sai thì null", () => {
    expect(startOfRange("2026-12-11", 3)).toBe("2026-12-09");
    expect(startOfRange("2026-03-02", 7)).toBe("2026-02-24");
    expect(startOfRange("", 3)).toBeNull();
  });
});
