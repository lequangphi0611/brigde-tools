import { describe, expect, it } from "vitest";
import type { AutoLogResultDto } from "../../shared/auto-log-result.ts";
import { autoLogBannerOf, notifyPlanOf } from "./banner-view.ts";
import { resultText, resultTone } from "./result-text.ts";

const base: AutoLogResultDto = {
  id: 1,
  date: "2026-12-29",
  outcome: "logged",
  dueAt: "2026-12-30T03:00:00Z",
  ranAt: "2026-12-30T06:20:00Z",
  late: false,
  loggedLines: 3,
  loggedMinutes: 360,
  leftLines: 0,
  uncertainLines: 0,
  checkLines: 0,
  missingMinutes: null,
  stopped: null,
  undo: null,
};
const one = (patch: Partial<AutoLogResultDto>) => autoLogBannerOf([{ ...base, ...patch }])!;
const none = { loggedLines: 0, loggedMinutes: 0 };

describe("206 banner một ngày", () => {
  it.each([
    [{}, "Đã tự log T3 29/12: 3 dòng, 6h", "ok", "Xem", "day"],
    [{ late: true }, "Đã tự log muộn T3 29/12: 3 dòng, 6h", "ok", "Xem", "day"],
    [{ checkLines: 1 }, "Đã tự log T3 29/12: 3 dòng, 1 dòng cần kiểm", "warn", "Xem", "day"],
    [{ outcome: "partial", leftLines: 1 }, "Đã tự log T3 29/12: 3 dòng, còn 1 dòng chưa log", "warn", "Xem", "chat"],
    [{ outcome: "partial", leftLines: 2, loggedLines: 1, stopped: "unauthorized" }, "Đã tự log T3 29/12: 1 dòng, còn 2 dòng chưa log", "warn", "Xem", "chat"],
    [{ outcome: "partial", leftLines: 1, checkLines: 1 }, "Đã tự log T3 29/12: 3 dòng, còn 1 dòng chưa log, 1 dòng cần kiểm", "warn", "Xem", "chat"],
    [{ outcome: "uncertain", loggedLines: 1, uncertainLines: 1 }, "Đã tự log T3 29/12: 1 dòng, 1 dòng chưa rõ", "warn", "Xem", "chat"],
    [{ outcome: "uncertain", loggedLines: 1, uncertainLines: 1, leftLines: 1 }, "Đã tự log T3 29/12: 1 dòng, 1 dòng chưa rõ, còn 1 dòng chưa log", "warn", "Xem", "chat"],
    [{ ...none, outcome: "uncertain", uncertainLines: 1 }, "Tự log T3 29/12: 1 dòng chưa rõ", "warn", "Xem", "chat"],
    [{ ...none, outcome: "below_threshold", missingMinutes: 30 }, "Chưa tự log T3 29/12: còn thiếu 30m", "warn", "Xem", "chat"],
    [{ ...none, outcome: "no_clean_line", leftLines: 2 }, "Chưa tự log T3 29/12: 2 dòng cần xem", "warn", "Xem", "chat"],
    [{ ...none, outcome: "empty_draft", missingMinutes: 300 }, "Chưa tự log T3 29/12: chưa có nháp, thiếu 5h", "warn", "Soạn log", "chat"],
    [{ ...none, outcome: "missed", late: true, leftLines: 3 }, "Chưa tự log T3 29/12: app tắt quá 24 giờ", "warn", "Xem", "chat"],
    [{ ...none, outcome: "missed", late: false, leftLines: 3 }, "Chưa tự log T3 29/12: nháp đổi liên tục quá 24 giờ", "warn", "Xem", "chat"],
    [{ ...none, outcome: "connection", leftLines: 3 }, "Chưa tự log T3 29/12: mất kết nối Jira", "warn", "Kết nối lại", "connection"],
    [{ ...none, outcome: "jira_error", leftLines: 3 }, "Chưa tự log T3 29/12: Jira không trả lời", "warn", "Xem", "chat"],
  ] as const)("%o", (patch, text, tone, label, to) => {
    const view = one(patch as Partial<AutoLogResultDto>);
    expect([view.text, view.tone, view.link.label, view.link.to]).toEqual([text, tone, label, to]);
    expect(view.link.date).toBe("2026-12-29");
    expect(view.ids).toEqual([1]);
    expect(view.outcome).toBe((patch as Partial<AutoLogResultDto>).outcome ?? "logged");
  });

  it("không có kết quả → null", () => expect(autoLogBannerOf([])).toBeNull());
});

describe("206 banner nhiều ngày", () => {
  const day = (id: number, date: string, patch: Partial<AutoLogResultDto> = {}): AutoLogResultDto => ({ ...base, id, date, ...patch });

  it("nêu các ngày cần xem, mở ngày cần xem đầu tiên", () => {
    const view = autoLogBannerOf([
      day(1, "2026-12-25", { outcome: "partial", leftLines: 1 }),
      day(2, "2026-12-26", { ...none, outcome: "below_threshold", missingMinutes: 60 }),
      day(3, "2026-12-27"),
    ])!;
    expect(view).toMatchObject({ outcome: "multi", tone: "warn", text: "Tự log 3 ngày, cần xem T6 25/12, T7 26/12", ids: [1, 2, 3], link: { label: "Xem", to: "chat", date: "2026-12-25" } });
  });
  it("ngày cần xem chỉ để kiểm trên Jira: mở trang ngày", () => {
    const view = autoLogBannerOf([day(1, "2026-12-25"), day(2, "2026-12-26", { checkLines: 1 })])!;
    expect(view).toMatchObject({ text: "Tự log 2 ngày, cần xem T7 26/12", link: { to: "day", date: "2026-12-26" } });
  });
  it("mọi ngày đều mất kết nối", () => {
    const lost = { ...none, outcome: "connection" as const };
    const view = autoLogBannerOf([day(1, "2026-12-25", lost), day(2, "2026-12-26", lost), day(3, "2026-12-27", lost)])!;
    expect(view).toMatchObject({ text: "Chưa tự log 3 ngày: mất kết nối Jira", link: { label: "Kết nối lại", to: "connection" } });
  });
  it("mọi ngày đều xong: câu gọn, mở ngày cũ nhất", () => {
    const view = autoLogBannerOf([day(2, "2026-12-26"), day(1, "2026-12-25", { late: true })])!;
    expect(view).toMatchObject({ tone: "ok", text: "Đã tự log muộn 2 ngày: 6 dòng, 12h", link: { label: "Xem", to: "day", date: "2026-12-25" } });
  });
});

it("206 thông báo: mỗi kết quả một lần", () => {
  expect(notifyPlanOf([1, 2], null)).toEqual({ fresh: [1, 2], next: "[1,2]" });
  expect(notifyPlanOf([2, 3], "[1,2]")).toEqual({ fresh: [3], next: "[1,2,3]" });
  expect(notifyPlanOf([1], "[1,2]").fresh).toEqual([]);
  expect(notifyPlanOf([1], "hỏng").fresh).toEqual([1]);
});

describe("206 câu trang ngày", () => {
  const of = (patch: Partial<AutoLogResultDto>, checks?: Parameters<typeof resultText>[1]) => resultText({ ...base, ...patch }, checks);

  it("nêu ticket lệch khi có danh sách kiểm, không có thì đếm dòng", () => {
    expect(of({ checkLines: 1 }, [{ issueKey: "SM-14", checks: ["day"] }])).toBe("Đã tự log 3 dòng, SM-14 lệch ngày trên Jira");
    expect(of({ checkLines: 2 }, [{ issueKey: "SM-14", checks: ["author"] }, { issueKey: "SM-2", checks: ["day", "author"] }])).toBe(
      "Đã tự log 3 dòng, SM-14 lệch người, SM-2 lệch ngày, lệch người trên Jira",
    );
    expect(of({ checkLines: 1 })).toBe("Đã tự log 3 dòng, 1 dòng cần kiểm");
  });
  it("mất kết nối giữa chừng, lỡ hẹn khi nháp đổi liên tục", () => {
    expect(of({ outcome: "partial", loggedLines: 1, leftLines: 2, stopped: "unreachable" })).toBe("Đã tự log 1 dòng rồi mất kết nối Jira");
    expect(of({ outcome: "partial", loggedLines: 1, leftLines: 2, stopped: "interrupted" })).toBe("Tự log 10:00 T4 30/12: 1 dòng, 6h");
    expect(of({ ...none, outcome: "missed", late: false })).toBe("Không tự log: nháp đổi liên tục quá 24 giờ");
    expect(of({ ...none, outcome: "empty_draft", missingMinutes: 300 })).toBe("Không tự log: chưa có nháp");
  });
});

describe("207 câu và dáng sau hoàn tác", () => {
  const undone = (undoneLines: number, uncertainLines = 0) => ({ available: true, undoneLines, undoneMinutes: undoneLines * 120, uncertainLines, openLines: 3 - undoneLines });
  const of = (patch: Partial<AutoLogResultDto>) => resultText({ ...base, loggedLines: 3, ...patch });

  it("hết thì không có tử/mẫu; một phần; có chưa rõ; dấu chưa rõ của lúc tự log là số khác", () => {
    expect(of({ undo: undone(3) })).toBe("Đã hoàn tác 3 dòng tự log, 6h");
    expect(of({ undo: undone(2) })).toBe("Đã hoàn tác 2/3 dòng tự log, 4h");
    expect(of({ undo: undone(1, 1) })).toBe("Đã hoàn tác 1/3 dòng tự log, 1 dòng chưa rõ");
    expect(of({ undo: undone(0, 1) })).toBe("Hoàn tác: 1 dòng chưa rõ");
    expect(of({ uncertainLines: 1, undo: undone(0) })).toBe("Đã tự log 3 dòng, 1 dòng chưa rõ");
  });
  it("trung tính; có lệnh xoá chưa rõ thì cảnh báo", () => {
    expect(resultTone({ ...base, undo: undone(3) }, false)).toBe("neutral");
    expect(resultTone({ ...base, undo: undone(1, 1) }, true)).toBe("warn");
  });
});

describe("207 dòng chưa rõ đã tự quyết, chưa dòng nào hoàn tác", () => {
  const r = { ...base, loggedLines: 3, leftLines: 0, undo: { available: true, undoneLines: 0, undoneMinutes: 0, uncertainLines: 0, openLines: 2 } };

  it("giữ câu tự log, dáng trung tính; đang cảnh báo thì vẫn cảnh báo", () => {
    expect(resultText(r)).toBe(resultText({ ...r, undo: null }));
    expect(resultTone(r, false)).toBe("neutral");
    expect(resultTone({ ...r, checkLines: 1 }, false)).toBe("warn");
  });
});
