import { describe, expect, it } from "vitest";
import type { DataOverviewDto, IdleBoardDto, PausedBoardDto } from "./api.ts";
import { boardName, emptyIdle, growthText, idleRowView, isJapanese, kindRows, noteText, pausedRowView, resultFor, showPausedLead, sizeText, summaryText } from "./data-logic.ts";

const KB = 1024;
const MB = KB ** 2;
const GB = KB ** 3;

const board = (over: Partial<IdleBoardDto> = {}): IdleBoardDto => ({
  seq: 2, title: "Portal cũ", owner: "fake", number: 2, removable: true, lastOpenedOn: "2026-08-17", idleDays: 38, issues: 148, bytes: 3.4 * MB, translations: 96, members: ["a", "b"], ...over,
});
const data = (over: Partial<DataOverviewDto> = {}): DataOverviewDto => ({
  today: "2026-09-24",
  totalBytes: 30 * MB,
  kinds: null,
  growth: { from: "2026-08-27", to: "2026-09-23", bytes: 5.6 * MB, perMonthBytes: 6.23 * MB },
  disk: { freeBytes: 212 * GB, totalBytes: 256 * GB },
  backups: { files: 11, bytes: 312 * MB },
  monthsLeft: 300,
  tight: false,
  boards: { countedSince: "2026-08-01", idleAfterDays: 30, idle: [], paused: [] },
  ...over,
});
const growthOf = (perMonthBytes: number) => ({ from: "2026-08-27", to: "2026-09-23", bytes: perMonthBytes, perMonthBytes });

describe("sizeText", () => {
  it("dưới 10 một số lẻ, từ 10 số nguyên, dưới 1 MB ghi KB", () => {
    expect([sizeText(6.23 * MB), sizeText(30 * MB), sizeText(104.76 * MB), sizeText(4.2 * GB), sizeText(512 * KB), sizeText(-2.3 * MB)]).toEqual(["6,2 MB", "30 MB", "105 MB", "4,2 GB", "512 KB", "2,3 MB"]);
  });
});

it("sizeText sát ranh giới thì lên đơn vị trên", () => {
  expect([sizeText(MB - 1), sizeText(MB - 600), sizeText(GB - 1), sizeText(1023 * KB)]).toEqual(["1 MB", "1.023 KB", "1 GB", "1.023 KB"]);
});

describe("câu đầu trang", () => {
  it("không lo", () => {
    expect(summaryText(data())).toBe("App đang lưu 30 MB, chưa cần lo về dung lượng");
    expect(growthText(data())).toBe("Tăng khoảng 6,2 MB mỗi tháng. Giữ tốc độ này thì sau một năm khoảng 105 MB.");
    expect(noteText(data())).toBe("Ổ đĩa của máy chạy app còn trống 212 GB, đủ dùng hơn 2 năm nữa. Có 11 bản sao lưu chiếm 312 MB, mỗi bản to bằng dữ liệu app. Số đo trễ tối đa 5 phút.");
    expect(noteText(data({ monthsLeft: 18 }))).toContain("đủ dùng khoảng 18 tháng nữa.");
  });
  it("nhỏ đi, không đổi, chưa biết", () => {
    expect(growthText(data({ growth: growthOf(-2.3 * MB) }))).toBe("Nhỏ đi khoảng 2,3 MB mỗi tháng.");
    expect(growthText(data({ growth: growthOf(0) }))).toBe("Gần như không đổi trong 30 ngày qua.");
    expect(growthText(data({ growth: null }))).toBe("Chưa biết tăng bao nhiêu mỗi tháng: cần số đo của ít nhất 14 ngày.");
    expect(noteText(data({ monthsLeft: null, backups: { files: 0, bytes: 0 } }))).toBe("Ổ đĩa của máy chạy app còn trống 212 GB. Chưa thấy bản sao lưu nào. Số đo trễ tối đa 5 phút.");
  });
  it("chưa đọc được ổ đĩa", () => {
    const d = data({ disk: null, monthsLeft: null });
    expect(summaryText(d)).toBe("App đang lưu 30 MB");
    expect(noteText(d)).toContain("Chưa đọc được ổ đĩa của máy chạy app, nên chưa biết còn đủ chỗ bao lâu.");
  });
  it("cần lo theo tháng", () => {
    const d = data({ totalBytes: 4.2 * GB, growth: growthOf(410 * MB), disk: { freeBytes: 25 * GB, totalBytes: null }, monthsLeft: 4, tight: true });
    expect(summaryText(d)).toBe("App đang lưu 4,2 GB, ổ đĩa chỉ còn đủ khoảng 4 tháng");
    expect(summaryText({ ...d, monthsLeft: 0 })).toBe("App đang lưu 4,2 GB, ổ đĩa còn chưa đủ 1 tháng");
    expect(growthText(d)).toBe("Tăng khoảng 410 MB mỗi tháng. Tính cả 11 bản sao lưu, mỗi bản to bằng dữ liệu app, thì ổ đĩa vơi khoảng 4,8 GB mỗi tháng.");
    expect(growthText({ ...d, backups: null })).toBe("Tăng khoảng 410 MB mỗi tháng.");
    expect(noteText(d)).toBe("Ổ đĩa của máy chạy app còn trống 25 GB. Số tháng tính tới lúc chỉ còn 5 GB, mốc app bắt đầu nhắc. Dọn ổ đĩa đó. Số đo trễ tối đa 5 phút.");
    expect(noteText({ ...d, boards: { ...d.boards, idle: [board()] } })).toContain("Dọn ổ đĩa đó, hoặc dừng quét board không ai mở để app tăng chậm lại.");
  });
  it("ổ đĩa dưới 5 GB", () => {
    const d = data({ disk: { freeBytes: Math.round(3.1 * GB), totalBytes: null }, monthsLeft: 0, tight: true });
    expect(summaryText(d)).toBe("Ổ đĩa của máy chạy app chỉ còn trống 3,1 GB");
    expect(summaryText({ ...d, disk: { freeBytes: 4.99 * GB, totalBytes: null } })).toBe("Ổ đĩa của máy chạy app chỉ còn trống 4,9 GB");
    expect(growthText(d)).toBe("App đang lưu 30 MB, 11 bản sao lưu chiếm 312 MB. Nên dọn ổ đĩa đó trước: đầy thì app không lưu được gì nữa.");
    expect(growthText({ ...d, backups: null })).toBe("App đang lưu 30 MB. Nên dọn ổ đĩa đó trước: đầy thì app không lưu được gì nữa.");
    expect(noteText(d)).toBe("Tăng khoảng 6,2 MB mỗi tháng. Số đo trễ tối đa 5 phút.");
    expect(noteText({ ...d, growth: null })).toBe("Chưa biết app tăng bao nhiêu mỗi tháng: cần số đo của ít nhất 14 ngày. Số đo trễ tối đa 5 phút.");
  });
});

describe("kindRows", () => {
  it("gộp Khác, lớn trước, chỗ trống cuối, thanh theo loại dài nhất", () => {
    const rows = kindRows(
      ([["free", 50], ["personal", 13], ["issue_list", 2], ["metrics", 3], ["other", 6], ["issue_content", 30]] as const).map(([kind, mb]) => ({ kind, bytes: mb * MB })),
      100 * MB,
    );
    expect(rows.map((r) => [r.kind, r.size, r.percent, r.width])).toEqual([
      ["issue_content", "30 MB", "30%", 60],
      ["personal", "13 MB", "13%", 26],
      ["other", "11 MB", "11%", 22],
      ["free", "50 MB", "50%", 100],
    ]);
  });
});

describe("board không ai mở", () => {
  it("lý do bảng trống", () => {
    const boards = data().boards;
    expect(emptyIdle({ ...boards, countedSince: null }, "2026-09-24").reason).toBe("not_started");
    expect(emptyIdle({ ...boards, countedSince: "2026-09-10" }, "2026-09-24")).toEqual({
      reason: "counting",
      text: "Chưa biết: app mới đếm từ 10/09. Sớm nhất là 10/10 trang này mới nêu được board không ai mở.",
    });
    expect(emptyIdle({ ...boards, countedSince: "2026-08-25" }, "2026-09-24").reason).toBe("none");
  });
  it("hàng của bảng", () => {
    expect(idleRowView(board(), "2026-09-24")).toMatchObject({ name: "Portal cũ", ref: "fake/2", opened: "17/08", openedSub: "38 ngày trước", issues: "148 issue", text: "3,4 MB chữ", translations: "96 mục", members: "a, b" });
    expect(idleRowView(board({ lastOpenedOn: null, idleDays: 35, members: [] }), "2026-09-24")).toMatchObject({ opened: "Chưa ai mở từ 20/08", openedSub: "35 ngày", members: "Chỉ admin" });
  });
  it("tên board", () => {
    expect(boardName({ title: null, owner: "fake", number: 3 })).toBe("fake/3");
    expect([isJapanese("在庫管理システム 2024"), isJapanese("Portal cũ")]).toEqual([true, false]);
  });
});

describe("board đang tạm dừng quét (018)", () => {
  const paused = (scan: PausedBoardDto["scan"]): PausedBoardDto => ({ ...board({ members: [] }), scan });
  const at = new Date(2026, 8, 12, 14, 20).toISOString();
  const now = new Date(2026, 8, 20);

  it("hàng: lúc tạm dừng và người bấm; đang chờ quét lại thì không ghi mốc", () => {
    expect(pausedRowView(paused({ state: "paused", pausedAt: at, pausedBy: "quan-tri" }), now)).toMatchObject({ state: "paused", since: "từ 14:20 ngày 12/09, quan-tri bấm", issues: "148 issue", members: "Chỉ admin" });
    expect(pausedRowView(paused({ state: "paused", pausedAt: at, pausedBy: null }), now).since).toBe("từ 14:20 ngày 12/09");
    expect(pausedRowView(paused({ state: "catching_up", pausedAt: at, pausedBy: "quan-tri" }), now)).toMatchObject({ state: "catching_up", since: null });
  });
  it("câu dẫn chỉ khi còn board tạm dừng", () => {
    const catching = paused({ state: "catching_up", pausedAt: at, pausedBy: null });
    expect(showPausedLead([catching])).toBe(false);
    expect(showPausedLead([catching, paused({ state: "paused", pausedAt: at, pausedBy: null })])).toBe(true);
  });
  it("câu kết quả ở khối tạm dừng, khối hết board thì lên khối không ai mở", () => {
    const result = { kind: "scan", area: "paused", text: "x" } as const;
    expect([resultFor(result, "paused", 1), resultFor(result, "idle", 1)]).toEqual([result, null]);
    expect(resultFor(result, "idle", 0)).toBe(result);
    expect(resultFor({ ...result, area: "idle" }, "paused", 1)).toBeNull();
  });
});
