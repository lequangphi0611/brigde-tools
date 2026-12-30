import { describe, expect, it } from "vitest";
import type { AutoLogSummary } from "../../shared/auto-log-result.ts";
import type { AutoLogPreviewDto, AutoLogScheduleDto } from "./api.ts";
import { boardAutoView, stayView, type BoardAutoInput } from "./board-view.ts";
import { resultText, resultTone } from "./result-text.ts";
import type { PreviewSnapshot } from "./preview-session.ts";

const schedule: AutoLogScheduleDto = {
  today: "2026-12-29",
  now: "2026-12-29T07:00:00Z",
  enabled: true,
  everEnabled: true,
  days: [],
  thresholdMinutes: 360,
  connection: "connected",
  next: null,
  hintAvailable: false,
};
const preview: AutoLogPreviewDto = {
  date: "2026-12-29",
  today: "2026-12-29",
  now: "2026-12-29T07:00:00Z",
  version: 3,
  state: "ready",
  at: "2026-12-30T03:00:00Z",
  thresholdMinutes: 360,
  loggedMinutes: 60,
  cleanMinutes: 360,
  missingMinutes: 0,
  cleanLines: 3,
  totalLines: 4,
  lines: [],
};
const snapshot = (patch: Partial<AutoLogPreviewDto> = {}, more: Partial<PreviewSnapshot> = {}): PreviewSnapshot => ({ preview: { ...preview, ...patch }, check: "missing", pending: null, failed: false, ...more });
const view = (patch: Partial<BoardAutoInput> = {}) => boardAutoView({ schedule, scheduleFailed: false, preview: snapshot(), version: 3, enableFailed: false, ...patch });

describe("dòng tự log ở bảng nháp (205 AC-1, AC-4, AC-7, AC-8)", () => {
  it("đủ ngưỡng: giờ, số dòng, chi tiết ngày ghi và tổng giờ", () => {
    expect(view()).toMatchObject({ state: "ready", text: "Tự log 10:00 mai · 3/4 dòng", action: null });
    expect(view()!.detail!.facts).toEqual([
      ["Lúc", "10:00 Thứ Tư, 30/12, còn 20 giờ"],
      ["Ghi vào", "Thứ Ba, 29/12"],
      ["Đủ giờ", "7h, cần 6h"],
    ]);
  });

  it("thiếu giờ, không dòng nào, giữ cả ngày, chưa có rule, ngày tắt, mất kết nối", () => {
    const of = (patch: Partial<AutoLogPreviewDto>) => view({ preview: snapshot(patch) })!;
    expect(of({ state: "below_threshold", missingMinutes: 60 })).toMatchObject({ text: "Còn thiếu 1h để tự log", warn: true });
    expect(of({ state: "no_clean_line" }).text).toBe("Chưa dòng nào tự log được");
    expect(of({ state: "all_held" })).toMatchObject({ text: "Đang giữ lại cả ngày", action: "unhold", detail: null });
    expect(of({ state: "no_rules" })).toMatchObject({ text: "Cần bộ rule mới tự log được", action: "rules" });
    expect(of({ state: "weekday_off", date: "2026-12-26", at: null })).toMatchObject({ state: "day_off", text: "Thứ Bảy không tự log", action: "change" });
    expect(of({ state: "connection_lost" })).toMatchObject({ text: "Tự log tạm dừng: mất kết nối Jira", action: "reconnect" });
    expect(of({ state: "empty" })).toMatchObject({ text: "Tự log 10:00 mai", detail: null });
  });

  it("tắt: Bật; chưa kết nối: Kết nối; bật lỗi: nói chưa bật được, vẫn là off; vừa bật mà bản cũ còn 'off' thì chưa nói gì", () => {
    const off = snapshot({ state: "off", at: null });
    const disabled = { ...schedule, enabled: false };
    expect(view({ schedule: disabled, preview: off })).toMatchObject({ text: "Tự log: tắt", action: "enable" });
    expect(view({ schedule: { ...disabled, connection: "not_connected" }, preview: off })).toMatchObject({ text: "Kết nối Jira trước để bật", action: "connect" });
    expect(view({ schedule: disabled, preview: off, enableFailed: true })).toMatchObject({ state: "off", text: "Chưa bật được", warn: true, action: "enable" });
    // Lần nhìn trước sau đó cũng không đọc được: vẫn nói lỗi bật, khung bật còn đó.
    expect(view({ schedule: disabled, preview: snapshot({ state: "off", at: null }, { failed: true }), enableFailed: true })).toMatchObject({ state: "off", text: "Chưa bật được" });
    expect(view({ preview: off })).toBeNull();
  });

  it("giờ hẹn không còn ở tương lai thì không nói 'Tự log <giờ>'", () => {
    for (const patch of [{}, { state: "empty" as const }, { state: "unchecked" as const }])
      expect(view({ preview: snapshot({ ...patch, now: preview.at! }) })).toBeNull();
    expect(view({ version: 4, preview: snapshot({ now: preview.at! }) })).toBeNull();
    expect(view({ preview: snapshot({ state: "passed", now: preview.at! }) })!.state).toBe("passed");
  });

  it("đang đợi người dùng rời tay hay đang thử lại thì bản lệch phiên bản vẫn nói đúng trạng thái", () => {
    for (const state of ["waiting_idle", "retrying"] as const) expect(view({ version: 4, preview: snapshot({ state }) })!.state).toBe(state);
  });

  it("unchecked của lần không check là đang kiểm; của missing mới là chưa đọc được Jira", () => {
    const unchecked = (check: PreviewSnapshot["check"], pending: PreviewSnapshot["pending"] = null) => view({ preview: snapshot({ state: "unchecked" }, { check, pending }) })!;
    expect(unchecked("none")).toMatchObject({ state: "checking", text: "Tự log 10:00 mai · đang kiểm…" });
    expect(unchecked("missing")).toMatchObject({ state: "unchecked", text: "Tự log 10:00 mai · chưa đọc được Jira", action: "recheck" });
    expect(unchecked("missing", "fresh").state).toBe("checking");
  });

  it("kết quả lệch phiên bản nháp bị bỏ: đang kiểm, không nói số cũ; trạng thái không theo nháp thì giữ", () => {
    const stale = view({ version: 4 })!;
    expect(stale.state).toBe("checking");
    expect(stale.detail!.facts.map(([k]) => k)).toEqual(["Lúc", "Ghi vào"]);
    expect(view({ version: 4, preview: snapshot({ state: "passed" }) })!.state).toBe("passed");
  });

  it("qua giờ: giờ hẹn và vì sao", () => {
    expect(view({ preview: snapshot({ state: "passed", at: "2026-12-29T03:00:00Z" }) })).toMatchObject({
      text: "Qua giờ tự log, hãy log tay",
      detail: { facts: [["Giờ hẹn", "10:00 Thứ Ba, 29/12"], ["Vì sao", "bạn bật tự log, đổi giờ hoặc thêm dòng sau giờ đó"]], holdDay: false, settings: true },
    });
  });

  it("lỗi tải lịch hoặc nhìn trước thì nói không biết; chưa tải xong thì chưa nói gì", () => {
    expect(view({ schedule: undefined, scheduleFailed: true })).toMatchObject({ state: "load_error", text: "Không tải được giờ tự log", action: "reload" });
    expect(view({ preview: snapshot({}, { failed: true }) })!.state).toBe("load_error");
    expect(view({ schedule: undefined })).toBeNull();
  });

  it("lúc tới giờ (206): câu tối thiểu", () => {
    const of = (patch: Partial<AutoLogPreviewDto>) => view({ preview: snapshot(patch) })!;
    expect(of({ state: "waiting_idle" })).toMatchObject({ text: "Tới giờ, đợi bạn sửa xong", detail: { holdDay: true } });
    expect(of({ state: "running", plannedLines: 3 }).text).toBe("Đang tự log 3 dòng…");
    expect(of({ state: "running" }).text).toBe("Đang tự log…");
    expect(of({ state: "retrying", retryAt: "2026-12-30T03:20:00Z" }).text).toBe("Jira chưa trả lời, thử lại 10:20");
  });
});

describe("câu kết quả không nói sai (206)", () => {
  const result: AutoLogSummary = {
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
  const of = (patch: Partial<AutoLogSummary>) => resultText({ ...result, ...patch });

  it("theo số đếm trước, rồi mới theo mã", () => {
    expect(of({})).toBe("Tự log 10:00 T4 30/12: 3 dòng, 6h");
    expect(of({ late: true })).toBe("Tự log muộn 13:20 T4 30/12: 3 dòng, 6h");
    expect(of({ outcome: "uncertain", loggedLines: 1, uncertainLines: 1 })).toBe("Đã tự log 1 dòng, 1 dòng chưa rõ");
    expect(of({ outcome: "uncertain", loggedLines: 0, uncertainLines: 1 })).toBe("Tự log: 1 dòng chưa rõ đã ghi chưa");
    expect(of({ outcome: "partial", loggedLines: 1, stopped: "unauthorized" })).toBe("Đã tự log 1 dòng rồi mất kết nối Jira");
    const undo = { available: true, undoneLines: 3, undoneMinutes: 360, uncertainLines: 0, openLines: 0 };
    expect(of({ undo })).toBe("Đã hoàn tác 3 dòng tự log, 6h");
    expect(of({ outcome: "below_threshold", loggedLines: 0, missingMinutes: 30 })).toBe("Không tự log: còn thiếu 30m");
    expect(of({ outcome: "no_clean_line", loggedLines: 0, leftLines: 2 })).toBe("Không tự log: 2 dòng cần xem");
    expect(of({ outcome: "missed", loggedLines: 0, late: true })).toBe("Không tự log: app tắt quá 24 giờ");
  });
});

describe("nhãn lý do ở dòng (205 AC-7, AC-9)", () => {
  const of = (patch: Partial<Parameters<typeof stayView>[0]>) => stayView({ reasons: [], held: false, dirty: false, outsideShown: false, noRules: false, ...patch });

  it("lý do đã hiện sẵn không gắn nhãn; ngoài rule, trùng, chồng giờ, đang giữ thì có", () => {
    expect(of({ reasons: ["duration_missing", "ticket_not_found"] })).toBeNull();
    expect(of({ reasons: ["outside_rules", "ticket_from_ai_outside"] })!.labels.map((l) => l.text)).toEqual(["Ngoài bộ rule"]);
    expect(of({ reasons: ["possible_duplicate", "time_overlap"], held: true })!.labels.map((l) => l.text)).toEqual(["Có thể trùng", "Chồng giờ", "Đang giữ"]);
    expect(of({ reasons: ["possible_duplicate"] })!.codes).toBe("possible_duplicate");
  });

  it("dòng đã sửa: bỏ lý do cũ, dấu của dòng vẫn theo nháp; đã bỏ giữ thì không còn 'Đang giữ'", () => {
    expect(of({ reasons: ["outside_rules"], dirty: true })).toBeNull();
    expect(of({ reasons: ["held"] })).toBeNull();
    expect(of({ dirty: true, held: true })!.codes).toBe("held");
    expect(of({ reasons: ["outside_rules"], outsideShown: true })).toBeNull();
    expect(of({ reasons: ["outside_rules"], noRules: true })).toBeNull();
  });
});

describe("chữ chưa lưu lúc sắp tự log (206)", () => {
  it("còn sắp tự log thì nói sẽ log bản cũ; đang tắt hay đã xong thì không đè", () => {
    expect(view({ unsavedRow: 2 })).toMatchObject({ state: "unsaved_error", text: "Dòng 2 chưa lưu, sẽ log bản cũ" });
    expect(view({ unsavedRow: 2, preview: snapshot({ state: "waiting_idle" }) })!.state).toBe("unsaved_error");
    expect(view({ unsavedRow: 2, preview: snapshot({ state: "off" }), schedule: { ...schedule, enabled: false } })!.state).toBe("off");
    expect(view({ unsavedRow: 2, preview: snapshot({ state: "running" }) })!.state).toBe("running");
  });
});

describe("dáng của kết quả ở trang ngày (206)", () => {
  const of = (patch: Partial<AutoLogSummary>, empty: boolean) => resultTone({ loggedLines: 1, leftLines: 0, uncertainLines: 1, checkLines: 0, undo: null, ...patch } as AutoLogSummary, empty);

  it("không còn dòng nháp thì không vàng nữa; lệch ngày, lệch người vẫn vàng; xong trọn thì xanh", () => {
    expect(of({}, false)).toBe("warn");
    expect(of({}, true)).toBe("neutral");
    expect(of({ checkLines: 1 }, true)).toBe("warn");
    expect(of({ uncertainLines: 0 }, false)).toBe("ok");
  });
});

describe("dáng dòng done ở bảng nháp và empty_draft (206)", () => {
  const result = { outcome: "logged", loggedLines: 1, leftLines: 1, uncertainLines: 0, checkLines: 0, undo: null, loggedMinutes: 60, late: false, ranAt: "2026-12-30T03:00:00Z", dueAt: "2026-12-30T03:00:00Z", stopped: null } as unknown as AutoLogSummary;
  const done = (patch: Partial<AutoLogSummary>, totalLines: number) => view({ preview: snapshot({ state: "done", totalLines, result: { ...result, ...patch } as never }) })!;

  it("còn việc thì cảnh báo, log đủ thì ok, nháp đã hết thì trung tính", () => {
    expect(done({}, 1)).toMatchObject({ warn: true });
    expect(done({}, 0)).toMatchObject({ warn: false });
    expect(done({}, 0).ok).toBeUndefined();
    expect(done({ leftLines: 0 }, 0)).toMatchObject({ warn: false, ok: true });
  });

  it("empty_draft: ngày chưa có worklog thì cảnh báo, đã có thì trung tính", () => {
    const r = { ...result, outcome: "empty_draft", loggedLines: 0, leftLines: 0 } as AutoLogSummary;
    expect(resultTone(r, true, true)).toBe("warn");
    expect(resultTone(r, true, false)).toBe("neutral");
    expect(resultTone(r, false, false)).toBe("neutral");
  });
});

describe("207 bảng nháp nói app đã dừng (206f)", () => {
  const result = { outcome: "uncertain", loggedLines: 1, leftLines: 1, uncertainLines: 1, checkLines: 0, undo: null, loggedMinutes: 180, late: false, ranAt: "2026-12-30T03:00:00Z", dueAt: "2026-12-30T03:00:00Z", stopped: "uncertain" } as unknown as AutoLogSummary;
  const text = (patch: Partial<AutoLogSummary>, totalLines = 2) => view({ preview: snapshot({ state: "done", totalLines, result: { ...result, ...patch } as never }) })!.text;

  it("thêm khi dừng giữa chừng, còn dòng chưa log và nháp còn dòng", () => {
    for (const stopped of ["uncertain", "deadline", "storage", "interrupted"]) expect(text({ stopped })).toContain(", app đã dừng nên còn dòng chưa log");
    for (const patch of [{ stopped: null }, { stopped: "unreachable" }, { leftLines: 0 }]) expect(text(patch)).not.toContain("app đã dừng");
    expect(text({}, 0)).not.toContain("app đã dừng");
    expect(text({ undo: { available: true, undoneLines: 1, undoneMinutes: 180, uncertainLines: 0, openLines: 0 } })).toBe("Đã hoàn tác 1 dòng tự log, 3h");
  });
});
