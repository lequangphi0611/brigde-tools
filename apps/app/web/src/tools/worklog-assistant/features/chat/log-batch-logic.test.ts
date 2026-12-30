import { confirmOutcomeOf } from "./api.ts";
import { confirmErrorText } from "./chat-copy.ts";
import { describe, expect, it } from "vitest";
import {
  batchOutcomeOf,
  previewReadOf,
  saveDraftOutcomeOf,
  turnOutcomeOf,
  type ChatMessageDto,
  type LogBatchPreviewDto,
  type LogBatchResultDto,
  type LogLineCheckDto,
  type LogLineResultDto,
} from "./api.ts";
import { turnErrorView } from "./chat-logic.ts";
import {
  batchFailureView,
  boardLogView,
  checkSentence,
  datesToRefresh,
  dialogPhase,
  lastDays,
  lineErrorText,
  opensLogDialog,
  previewNoticeView,
  resultView,
  selectionView,
  duplicateView,
} from "./log-batch-logic.ts";
import { failureText } from "./save-status.ts";

const line = (entryId: number, date: string, logTicket: string | null, minutes: number | null, description: string, patch: Partial<LogLineCheckDto> = {}): LogLineCheckDto => ({
  entryId,
  date,
  logTicket,
  workRef: null,
  durationMinutes: minutes,
  description,
  ticketSource: "rules",
  issueSummary: null,
  startTime: (patch.blocks ?? []).length > 0 ? null : "09:00",
  blocks: [],
  warnings: [],
  duplicates: [],
  ...patch,
});

/** Như e2e AC-7: 10/12 một dòng SM-1 30m; 11/12 SM-1 90m + SM-2 60m; thêm một dòng bị chặn ngày 11/12. */
const PREVIEW: LogBatchPreviewDto = {
  today: "2026-12-11",
  days: [
    { date: "2026-12-10", version: 1, loggableMinutes: 30, loggableLines: 1, blockedLines: 0 },
    { date: "2026-12-11", version: 3, loggableMinutes: 150, loggableLines: 2, blockedLines: 1 },
  ],
  lines: [
    line(3, "2026-12-10", "SM-1", 30, "c sao-mai/web#3", { issueSummary: "Sao Mai dev" }),
    line(1, "2026-12-11", "SM-1", 90, "Sửa form đăng nhập sao-mai/web#12", { issueSummary: "Sao Mai dev" }),
    line(2, "2026-12-11", "SM-2", 60, "Họp daily", { issueSummary: "Sao Mai họp", startTime: "10:30", warnings: ["ticket_from_ai_outside"] }),
    line(4, "2026-12-11", null, 30, "Review", { ticketSource: null, blocks: ["ticket_missing"], warnings: ["outside_rules"] }),
  ],
  tickets: [],
  loggableLines: 3,
  blockedLines: 1,
  maxLines: 30,
  duplicateCheck: "checked",
};

describe("tóm tắt hộp theo ngày đang chọn (096 AC-15, UI-5 làm rõ 3)", () => {
  it("205: dòng đang giữ được đánh dấu, vẫn nằm trong lô sẽ log", () => {
    const v = selectionView({ ...PREVIEW, lines: PREVIEW.lines.map((l) => (l.entryId === 1 ? { ...l, held: true as const } : l)) }, {});
    expect(v.groups.flatMap((g) => g.lines).filter((l) => l.held).map((l) => l.entryId)).toEqual([1]);
    expect(v.payload).toEqual(selectionView(PREVIEW, {}).payload);
  });

  it("mọi ngày chọn: số dòng, giờ, số ngày, ticket sắp theo phút rồi khoá, thân POST", () => {
    const v = selectionView(PREVIEW, {});
    expect(v.summary).toEqual({ loggable: 3, blocked: 1, text: "Sẽ log 3 dòng · 3h trong 2 ngày", sub: "1 dòng bị chặn: ở lại nháp để sửa." });
    expect(v.tickets).toEqual([
      { ticket: "SM-1", summary: "Sao Mai dev", lines: 2, minutes: 120, duration: "2h" },
      { ticket: "SM-2", summary: "Sao Mai họp", lines: 1, minutes: 60, duration: "1h" },
    ]);
    expect(v.days.map((d) => [d.date, d.selected, d.label, d.stats])).toEqual([
      ["2026-12-10", true, "Thứ Năm, 10/12/2026", "1 dòng · 30m"],
      ["2026-12-11", true, "Thứ Sáu, 11/12/2026", "3 dòng · 2h 30m · 1 bị chặn"],
    ]);
    expect(v.groups.map((g) => [g.listLabel, g.lines.map((l) => l.entryId)])).toEqual([
      ["Dòng nháp Thứ Năm, 10/12/2026", [3]],
      ["Dòng nháp Thứ Sáu, 11/12/2026", [4, 1, 2]],
    ]);
    expect(v.confirmLabel).toBe("Log 3 dòng lên Jira");
    expect(v.canConfirm).toBe(true);
    expect(v.payload).toEqual({ days: [{ date: "2026-12-10", version: 1 }, { date: "2026-12-11", version: 3 }], entryIds: [3, 1, 2], starts: [{ entryId: 3, startTime: "09:00" }, { entryId: 1, startTime: "09:00" }, { entryId: 2, startTime: "10:30" }] });
  });

  it("bỏ chọn 11/12: 1 dòng, 30m, chỉ ticket và dòng của 10/12; chọn lại thì về như cũ", () => {
    const v = selectionView(PREVIEW, { "2026-12-11": false });
    expect(v.summary).toEqual({ loggable: 1, blocked: 0, text: "Sẽ log 1 dòng · 30m", sub: "Không có dòng bị chặn." });
    expect(v.tickets).toEqual([{ ticket: "SM-1", summary: "Sao Mai dev", lines: 1, minutes: 30, duration: "30m" }]);
    expect(v.groups.map((g) => g.date)).toEqual(["2026-12-10"]);
    expect(v.days[1]!.selected).toBe(false);
    expect(v.payload).toEqual({ days: [{ date: "2026-12-10", version: 1 }], entryIds: [3], starts: [{ entryId: 3, startTime: "09:00" }] });
    expect(selectionView(PREVIEW, { "2026-12-11": true }).summary.loggable).toBe(3);
  });

  it("nhãn mã chặn và cảnh báo theo copy UI-3", () => {
    const v = selectionView(PREVIEW, {});
    const l4 = v.groups[1]!.lines[0]!;
    expect(l4).toMatchObject({ ticket: "—", duration: "30m", blocked: true, blocks: [{ code: "ticket_missing", label: "Thiếu ticket log" }], warnings: [{ code: "outside_rules", label: "Ngoài bộ rule" }] });
    expect(v.groups[1]!.lines[2]!.warnings).toEqual([{ code: "ticket_from_ai_outside", label: "Ticket do AI chọn" }]);
    const all = selectionView(
      {
        ...PREVIEW,
        lines: [
          line(9, "2026-12-11", "SM-9", null, "", {
            blocks: ["future_date", "ticket_missing", "duration_missing", "description_missing", "ticket_not_found", "ticket_forbidden"],
          }),
        ],
      },
      {},
    );
    expect(all.groups[0]!.lines[0]!.blocks.map((b) => b.label)).toEqual([
      "Ngày chưa tới",
      "Thiếu ticket log",
      "Thiếu giờ",
      "Thiếu description",
      "Jira không thấy ticket",
      "Không xem được ticket trên Jira",
    ]);
    expect(all.groups[0]!.lines[0]!.duration).toBe("—");
  });

  it("nút xác nhận vô hiệu khi 0 dòng (kèm lý do) hoặc > 30", () => {
    const noDraft = selectionView({ ...PREVIEW, days: [], lines: [] }, {});
    expect([noDraft.canConfirm, noDraft.empty, noDraft.payload, noDraft.summary.text]).toEqual([false, "no_draft", null, "Chưa có dòng nào để log"]);
    const none = selectionView(PREVIEW, { "2026-12-10": false, "2026-12-11": false });
    expect([none.canConfirm, none.empty, none.groups.length]).toEqual([false, "none_selected", 0]);
    const blocked = selectionView({ ...PREVIEW, lines: [PREVIEW.lines[3]!] }, {});
    expect([blocked.canConfirm, blocked.empty, blocked.confirmLabel]).toEqual([false, "all_blocked", "Log 0 dòng lên Jira"]);
    const many = Array.from({ length: 31 }, (_, i) => line(100 + i, "2026-12-11", "SM-1", 10, `d${i} sao-mai/web#${i}`));
    const over = selectionView({ ...PREVIEW, lines: many }, {});
    expect([over.canConfirm, over.overLimit, over.empty, over.payload]).toEqual([false, true, null, null]);
    const thirty = selectionView({ ...PREVIEW, lines: many.slice(0, 30) }, {});
    expect([thirty.canConfirm, thirty.overLimit]).toEqual([true, false]);
  });
});

describe("điểm vào (096 AC-15, UI-1)", () => {
  it("nút log vô hiệu khi bảng không có dòng hoặc đang chờ AI; chỉ chờ AI mới có câu nhắc", () => {
    expect(boardLogView({ lines: 2, chatPending: false })).toEqual({ enabled: true, hint: null });
    expect(boardLogView({ lines: 0, chatPending: true })).toEqual({ enabled: false, hint: null });
    expect(boardLogView({ lines: 2, chatPending: true })).toEqual({ enabled: false, hint: "chat_pending" });
  });

  it("tin log_request vừa nhận mở hộp; tin khác thì không; 31 ngày tới hôm nay", () => {
    const ai = (kind: ChatMessageDto["kind"]): ChatMessageDto => ({ id: 2, role: "assistant", text: "x", createdAt: "", createdTime: "10:00", ...(kind ? { kind } : {}) });
    const user: ChatMessageDto = { id: 1, role: "user", text: "log đi", createdAt: "", createdTime: "10:00" };
    expect(opensLogDialog([user, ai("log_request")])).toBe(true);
    expect(opensLogDialog([user, ai("question")])).toBe(false);
    expect(opensLogDialog([])).toBe(false);
    const days = lastDays("2026-12-11");
    expect(days).toHaveLength(31);
    expect([days[0], days[30]]).toEqual(["2026-11-11", "2026-12-11"]);
  });
});

describe("đọc response (096 D-12)", () => {
  it("preview: 200 hợp lệ, lỗi theo mã, thân hỏng / mã lạ / mạng → app_error", () => {
    expect(previewReadOf({ status: 200, json: PREVIEW })).toEqual({ ok: true, preview: PREVIEW });
    expect(previewReadOf({ status: 200, json: { ...PREVIEW, lines: [{ ...PREVIEW.lines[0], blocks: ["lạ"] }] } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(previewReadOf({ status: 409, json: { error: "not_connected" } })).toEqual({ ok: false, failure: { error: "not_connected" } });
    expect(previewReadOf({ status: 422, json: { error: "too_many_tickets", max: 30 } })).toEqual({ ok: false, failure: { error: "too_many_tickets", max: 30 } });
    expect(previewReadOf({ status: 422, json: { error: "jira_check_failed", check: { kind: "http", status: 502 } } })).toEqual({
      ok: false,
      failure: { error: "jira_check_failed", check: { kind: "http", status: 502 } },
    });
    expect(previewReadOf({ status: 400, json: { error: "invalid_date" } })).toEqual({ ok: false, failure: { error: "invalid_date" } });
    expect(previewReadOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(previewReadOf(null)).toEqual({ ok: false, failure: { error: "app_error" } });
  });

  it("lô: 200, các mã lỗi; issueUrl không phải http(s) bị từ chối", () => {
    const result = { results: [{ entryId: 1, date: "2026-12-11", logTicket: "SM-1", status: "logged", worklogId: "700001", issueUrl: "https://jira.example/browse/SM-1" }], stopped: null, days: [{ date: "2026-12-11", version: 2 }] };
    expect(batchOutcomeOf({ status: 200, json: result })).toEqual({ ok: true, result });
    expect(batchOutcomeOf({ status: 200, json: { ...result, results: [{ ...result.results[0], issueUrl: "javascript:alert(1)" }] } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(batchOutcomeOf({ status: 409, json: { error: "needs_reentry", reason: "identity_changed" } })).toEqual({ ok: false, failure: { error: "needs_reentry", reason: "identity_changed" } });
    expect(batchOutcomeOf({ status: 409, json: { error: "needs_reentry" } })).toEqual({ ok: false, failure: { error: "needs_reentry" } });
    expect(batchOutcomeOf({ status: 409, json: { error: "draft_changed", dates: ["2026-12-11"] } })).toEqual({ ok: false, failure: { error: "draft_changed", dates: ["2026-12-11"] } });
    expect(batchOutcomeOf({ status: 422, json: { error: "lines_blocked", entryIds: [2] } })).toEqual({ ok: false, failure: { error: "lines_blocked", entryIds: [2] } });
    expect(batchOutcomeOf({ status: 422, json: { error: "identity_check_failed", check: { kind: "unreachable", reason: "refused" } } })).toEqual({
      ok: false,
      failure: { error: "identity_check_failed", check: { kind: "unreachable", reason: "refused" } },
    });
    expect(batchOutcomeOf({ status: 409, json: { error: "batch_in_progress" } })).toEqual({ ok: false, failure: { error: "batch_in_progress" } });
    expect(batchOutcomeOf({ status: 400, json: { error: "invalid_date" } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(batchOutcomeOf({ status: 500, json: null })).toEqual({ ok: false, failure: { error: "app_error" } });
  });

  it("batch_in_progress ở lưu nháp và lượt chat (D-8): câu UI-3, data-error", () => {
    expect(saveDraftOutcomeOf({ status: 409, json: { error: "batch_in_progress" } })).toEqual({ kind: "batch_in_progress" });
    expect(failureText({ kind: "batch", want: null })).toBe("Chưa lưu: Một lô log khác của bạn đang chạy (có thể ở tab khác).");
    const turn = turnOutcomeOf({ status: 409, json: { error: "batch_in_progress" } });
    expect(turn).toEqual({ ok: false, failure: { error: "batch_in_progress" } });
    expect(turnErrorView({ error: "batch_in_progress" })).toEqual({ kind: "error", error: "batch_in_progress", text: "Một lô log khác của bạn đang chạy (có thể ở tab khác)." });
  });
});

describe("Notice lỗi preview và lỗi lô (096 AC-15, UI-3)", () => {
  it("preview: chưa kết nối / cần nhập lại có link, chưa đặt địa chỉ không link, kiểm Jira lỗi có Thử lại", () => {
    expect(previewNoticeView({ error: "not_connected" })).toMatchObject({ title: "Chưa kết nối Jira", connectLink: true, retry: false });
    expect(previewNoticeView({ error: "needs_reentry" })).toMatchObject({ title: "Cần nhập lại token Jira", connectLink: true });
    expect(previewNoticeView({ error: "jira_url_not_set" })).toMatchObject({ body: "Admin cần đặt địa chỉ Jira của công ty trước khi log được. Báo admin.", connectLink: false, retry: false });
    expect(previewNoticeView({ error: "jira_check_failed", check: { kind: "unreachable", reason: "dns" } })).toMatchObject({
      kind: "unreachable",
      title: "Chưa kiểm được ticket trên Jira",
      body: "Không kết nối được tới Jira. Chưa có gì được ghi lên Jira.",
      retry: true,
    });
    expect(previewNoticeView({ error: "too_many_tickets", max: 30 })).toMatchObject({ title: "Quá 30 ticket khác nhau", retry: false });
    expect(previewNoticeView({ error: "invalid_date" })).toMatchObject({ title: "Ngày không hợp lệ" });
    expect(previewNoticeView({ error: "app_error" })).toMatchObject({ title: "Không kiểm được nháp", retry: true });
    expect([checkSentence({ kind: "http", status: 503 }), checkSentence({ kind: "redirect" }), checkSentence({ kind: "not_jira" })]).toEqual([
      "Jira trả lỗi 503.",
      "Jira chuyển hướng yêu cầu: kiểm tra địa chỉ Jira với admin.",
      "Địa chỉ Jira không trả về dữ liệu của Jira.",
    ]);
  });

  it("lô: draft_changed/lines_blocked tự kiểm lại ở ready; batch_in_progress/identity/too_many ở ready; định danh/kết nối/không response ở error", () => {
    expect(batchFailureView({ error: "draft_changed", dates: ["2026-12-11"] })).toMatchObject({ place: "ready", recheck: true, notice: { title: "Nháp vừa đổi ở nơi khác: kiểm lại", connectLink: false } });
    expect(batchFailureView({ error: "lines_blocked", entryIds: [2] })).toMatchObject({ place: "ready", recheck: true, notice: { title: "Có dòng vừa bị chặn" } });
    expect(batchFailureView({ error: "batch_in_progress" })).toMatchObject({ place: "ready", recheck: false, notice: { title: "Một lô log khác của bạn đang chạy (có thể ở tab khác).", body: "Đợi lô đó xong rồi bấm log lại." } });
    expect(batchFailureView({ error: "identity_check_failed", check: { kind: "unreachable", reason: "refused" } })).toMatchObject({
      place: "ready",
      notice: { kind: "unreachable", body: "Không kết nối được tới Jira. Chưa có gì được ghi lên Jira. Bấm log lại để thử lại." },
    });
    expect(batchFailureView({ error: "too_many_lines", max: 30 })).toMatchObject({ place: "ready", notice: { title: null, body: "Tối đa 30 dòng mỗi lần: bỏ chọn bớt ngày." } });
    expect(batchFailureView({ error: "needs_reentry", reason: "identity_changed" })).toMatchObject({
      place: "error",
      notice: { error: "needs_reentry", reason: "identity_changed", connectLink: true, body: expect.stringContaining("thuộc một tài khoản Jira khác") },
    });
    expect(batchFailureView({ error: "not_connected" })).toMatchObject({ place: "error", notice: { connectLink: true } });
    expect(batchFailureView({ error: "app_error" })).toMatchObject({ place: "error", notice: { title: "Không nhận được kết quả từ app", retry: false } });
  });
});

const res = (entryId: number, status: LogLineResultDto["status"], patch: Partial<LogLineResultDto> = {}): LogLineResultDto => ({ entryId, date: "2026-12-11", logTicket: "SM-1", status, ...patch });

describe("kết quả theo dòng (096 AC-15, UI-3)", () => {
  it("đã log: link, Worklog #id, cảnh báo đọc lại; lỗi: câu theo kind + messages chữ thuần; dừng; Kiểm lại", () => {
    const result: LogBatchResultDto = {
      results: [
        res(1, "logged", { worklogId: "700001", issueUrl: "https://j/browse/SM-1", warnings: ["check_day"] }),
        res(2, "failed", { error: { kind: "rejected", status: 400, messages: ["Ticket <b>đang</b> ở kỳ đã khoá"] } }),
        res(3, "failed", { logTicket: "SM-2", error: { kind: "forbidden" } }),
      ],
      stopped: null,
      days: [{ date: "2026-12-11", version: 4 }],
    };
    const v = resultView(result, PREVIEW);
    expect([v.logged, v.total, v.summary, v.sub, v.stopped, v.recheck]).toEqual([1, 3, "Đã log 1/3 dòng.", "Dòng lỗi vẫn ở nháp: sửa rồi log lại.", null, true]);
    const [r1, r2, r3] = v.groups[0]!.rows;
    expect(r1).toMatchObject({ statusLabel: "Đã log", tone: "ok", issueUrl: "https://j/browse/SM-1", worklogId: "Worklog #700001", duration: "1h 30m", error: null });
    expect(r1!.warnings).toEqual([{ code: "check_day", label: "Kiểm tra lại trên Jira: ngày khác dự kiến." }]);
    expect(r2).toMatchObject({ statusLabel: "Lỗi", tone: "failed", issueUrl: null, worklogId: null, error: { kind: "rejected", text: "Jira từ chối ghi dòng này.", tone: "failed" } });
    expect(r2!.messages).toEqual(["Jira báo: Ticket <b>đang</b> ở kỳ đã khoá"]);
    expect(r3!.error?.text).toBe("Bạn không có quyền log vào ticket này trên Jira.");
  });

  it("dừng vì không rõ: câu nhắc ở dòng, Notice dừng, không Kiểm lại; not_attempted có câu", () => {
    const v = resultView(
      { results: [res(1, "logged", { worklogId: "1", issueUrl: "https://j/browse/SM-1" }), res(2, "uncertain", { error: { kind: "unreachable", reason: "timeout" } }), res(3, "not_attempted")], stopped: "uncertain", days: [] },
      PREVIEW,
    );
    const [, r2, r3] = v.groups[0]!.rows;
    expect(r2!.error).toEqual({ kind: "unreachable", text: "Jira không trả lời trong 10 giây. Xem khối Đã log trên Jira trước khi log lại dòng này.", tone: "warning" });
    expect(r2!.statusLabel).toBe("Không rõ đã ghi chưa");
    expect(r3).toMatchObject({ statusLabel: "Chưa log", tone: "neutral", notAttempted: "Lô dừng trước dòng này; dòng vẫn ở nháp.", error: null });
    expect(v.stopped).toEqual({ reason: "uncertain", text: expect.stringContaining("Không rõ Jira đã ghi"), connectLink: false });
    expect(v.recheck).toBe(false);
    expect(resultView({ results: [res(1, "failed", { error: { kind: "unauthorized" } }), res(2, "not_attempted")], stopped: "unauthorized", days: [] }, PREVIEW)).toMatchObject({
      stopped: { reason: "unauthorized", connectLink: true },
      recheck: true,
    });
    expect(resultView({ results: [res(1, "logged")], stopped: null, days: [] }, PREVIEW)).toMatchObject({ sub: null, recheck: false });
  });

  it("câu lỗi mọi kind", () => {
    const f = (kind: string, extra: object = {}) => lineErrorText(res(1, "failed", { error: { kind: kind as never, ...extra } }));
    const u = (kind: string, extra: object = {}) => lineErrorText(res(1, "uncertain", { error: { kind: kind as never, ...extra } }));
    expect([f("not_found"), f("unauthorized"), f("unreachable", { reason: "dns" }), f("http", { status: 409 })]).toEqual([
      "Jira không thấy ticket này nữa.",
      "Jira từ chối token của bạn.",
      "Không kết nối được tới Jira; dòng này chưa được gửi.",
      "Jira trả lỗi 409.",
    ]);
    const hint = " Xem khối Đã log trên Jira trước khi log lại dòng này.";
    expect([u("unreachable", { reason: "network" }), u("not_jira"), u("redirect"), u("http", { status: 502 }), u("storage")]).toEqual([
      "Mất kết nối khi đang gửi." + hint,
      "Jira trả về dữ liệu không đọc được." + hint,
      "Jira chuyển hướng yêu cầu." + hint,
      "Jira lỗi 502." + hint,
      "Jira đã nhận nhưng app không lưu được kết quả." + hint,
    ]);
    expect(lineErrorText(res(1, "logged"))).toBeNull();
  });
});

describe("sau lô và trạng thái hộp (096 AC-15, UI-2)", () => {
  const sent = { days: [{ date: "2026-12-10", version: 1 }], entryIds: [3], starts: [{ entryId: 3, startTime: "09:00" }] };
  it("làm mới nháp các ngày sau 200, draft_changed, lines_blocked, không response; không làm mới khi lô bị từ chối trước khi ghi", () => {
    expect(datesToRefresh({ ok: true, result: { results: [], stopped: null, days: [{ date: "2026-12-10", version: 2 }] } }, sent)).toEqual(["2026-12-10"]);
    expect(datesToRefresh({ ok: false, failure: { error: "draft_changed", dates: ["2026-12-11"] } }, sent)).toEqual(["2026-12-11", "2026-12-10"]);
    expect(datesToRefresh({ ok: false, failure: { error: "lines_blocked", entryIds: [3] } }, sent)).toEqual(["2026-12-10"]);
    expect(datesToRefresh({ ok: false, failure: { error: "app_error" } }, sent)).toEqual(["2026-12-10"]);
    expect(datesToRefresh({ ok: false, failure: { error: "batch_in_progress" } }, sent)).toBeNull();
    expect(datesToRefresh({ ok: false, failure: { error: "needs_reentry", reason: "identity_changed" } }, sent)).toBeNull();
  });

  it("data-state: đang gửi thắng mọi thứ; kết quả; lỗi; đang kiểm", () => {
    const ok = { ok: true as const, preview: PREVIEW };
    expect(dialogPhase({ sending: true, batch: null, fetching: false, read: ok })).toBe("logging");
    expect(dialogPhase({ sending: false, batch: { kind: "done", result: { results: [], stopped: null, days: [] } }, fetching: false, read: ok })).toBe("done");
    expect(dialogPhase({ sending: false, batch: { kind: "error", notice: previewNoticeView({ error: "app_error" }) }, fetching: false, read: ok })).toBe("error");
    expect(dialogPhase({ sending: false, batch: null, fetching: true, read: ok })).toBe("checking");
    expect(dialogPhase({ sending: false, batch: null, fetching: false, read: undefined })).toBe("checking");
    expect(dialogPhase({ sending: false, batch: null, fetching: false, read: ok })).toBe("ready");
    expect(dialogPhase({ sending: false, batch: null, fetching: false, read: { ok: false, failure: { error: "not_connected" } } })).toBe("error");
  });
});

describe("097 cảnh báo log trùng (AC-7, UI-1…UI-5)", () => {
  const dupJira = { worklogId: "30001", startTime: "09:00", timeSpentSeconds: 5400, source: "jira" as const, match: ["duration" as const] };
  const dupTool = { worklogId: "700001", startTime: "09:00", timeSpentSeconds: 5400, source: "tool" as const, match: ["description" as const] };
  const DUP: LogBatchPreviewDto = {
    ...PREVIEW,
    lines: [
      line(3, "2026-12-10", "SM-1", 30, "c sao-mai/web#3", { warnings: ["possible_duplicate"], duplicates: [dupJira] }),
      line(1, "2026-12-11", "SM-1", 90, "a", { warnings: ["possible_duplicate"], duplicates: [dupJira, dupTool] }),
      line(2, "2026-12-11", "SM-2", 60, "Họp daily", { warnings: ["outside_rules", "possible_duplicate"], duplicates: [dupJira] }),
      line(4, "2026-12-11", "SM-1", 30, "Review", { blocks: ["ticket_not_found"], warnings: ["possible_duplicate"], duplicates: [dupJira] }),
    ],
  };

  it("copy chi tiết theo source/match và formatWorklogDuration; data-match nối bằng dấu cách", () => {
    expect(duplicateView(dupJira)).toEqual({ worklogId: "30001", source: "jira", match: "duration", text: "Đã có trên Jira: 09:00 · 1h 30m · log ngoài tool" });
    expect(duplicateView(dupTool)).toEqual({ worklogId: "700001", source: "tool", match: "description", text: "Đã có trên Jira: 09:00 · 1h 30m · tool đã log · cùng description" });
    expect(duplicateView({ ...dupTool, timeSpentSeconds: 7200, match: ["duration", "description"] })).toMatchObject({ match: "duration description", text: "Đã có trên Jira: 09:00 · 2h · tool đã log · cùng description" });
    expect(duplicateView({ ...dupJira, startTime: "10:00", timeSpentSeconds: 1800 }).text).toBe("Đã có trên Jira: 10:00 · 30m · log ngoài tool");
  });

  it("nhãn possible_duplicate đứng sau cảnh báo 096; dòng bị chặn vẫn có nhãn + chi tiết", () => {
    const v = selectionView(DUP, {});
    const [l4, l1, l2] = v.groups[1]!.lines;
    expect(l1!.duplicates.map((d) => d.worklogId)).toEqual(["30001", "700001"]);
    expect(l2!.warnings).toEqual([
      { code: "outside_rules", label: "Ngoài bộ rule" },
      { code: "possible_duplicate", label: "Có thể trùng worklog đã có" },
    ]);
    expect(l4).toMatchObject({ blocked: true, warnings: [{ code: "possible_duplicate" }], duplicates: [{ worklogId: "30001" }] });
  });

  it("selectionView đếm k theo dòng sẽ log của ngày đang chọn; k = 0 → không câu; không đổi tóm tắt/nút 096", () => {
    const all = selectionView(DUP, {});
    expect(all.duplicates).toEqual({ count: 3, text: "3 dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log." });
    expect(all.confirmLabel).toBe("Log 3 dòng lên Jira");
    expect(all.duplicateUnavailable).toBeNull();
    expect(selectionView(DUP, { "2026-12-11": false }).duplicates).toEqual({ count: 1, text: "1 dòng có thể trùng worklog đã có trên Jira: xem lại trước khi log." });
    expect(selectionView(DUP, { "2026-12-10": false, "2026-12-11": false }).duplicates).toEqual({ count: 0, text: null });
    expect(selectionView(PREVIEW, {}).duplicates).toEqual({ count: 0, text: null });
  });

  it("duplicateCheck unavailable → câu không kiểm được, kể cả khi không chọn ngày nào", () => {
    const text = 'Không kiểm được log trùng và chồng giờ lúc này: xem khối "Đã log trên Jira" của từng ngày trước khi log.';
    expect(selectionView({ ...PREVIEW, duplicateCheck: "unavailable" }, {}).duplicateUnavailable).toBe(text);
    expect(selectionView({ ...PREVIEW, duplicateCheck: "unavailable" }, { "2026-12-10": false, "2026-12-11": false }).duplicateUnavailable).toBe(text);
  });

  it("parse: nhận duplicates/duplicateCheck; từ chối source, match, startTime, duplicateCheck lạ hay thiếu trường", () => {
    expect(previewReadOf({ status: 200, json: DUP })).toEqual({ ok: true, preview: DUP });
    const bad = (patch: Record<string, unknown>) => previewReadOf({ status: 200, json: { ...DUP, lines: [{ ...DUP.lines[0], duplicates: [{ ...dupJira, ...patch }] }] } });
    for (const patch of [{ source: "lạ" }, { match: ["lạ"] }, { match: [] }, { match: ["duration", "duration"] }, { startTime: "9:00" }, { worklogId: 1 }, { timeSpentSeconds: -1 }]) {
      expect(bad(patch), JSON.stringify(patch)).toEqual({ ok: false, failure: { error: "app_error" } });
    }
    const { duplicates: _d, ...noDuplicates } = DUP.lines[0]!;
    expect(previewReadOf({ status: 200, json: { ...DUP, lines: [noDuplicates] } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(previewReadOf({ status: 200, json: { ...DUP, lines: [{ ...DUP.lines[0], warnings: ["lạ"] }] } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(previewReadOf({ status: 200, json: { ...DUP, duplicateCheck: "lạ" } })).toEqual({ ok: false, failure: { error: "app_error" } });
    const { duplicateCheck: _c, ...noCheck } = DUP;
    expect(previewReadOf({ status: 200, json: noCheck })).toEqual({ ok: false, failure: { error: "app_error" } });
  });
});

describe("102 AC-13 Notice chưa kết nối của hộp log theo Loại Jira", () => {
  it("Cloud đổi thân câu not_connected; Server/đang tải giữ nguyên; lỗi khác không đổi", async () => {
    const { noticeForFlavor } = await import("./log-batch-logic.ts");
    const nc = previewNoticeView({ error: "not_connected" });
    expect(noticeForFlavor(nc, "cloud")).toEqual({ ...nc, body: "Kết nối Jira bằng email và API token Atlassian của chính bạn để log work. Nháp vẫn giữ nguyên." });
    expect(noticeForFlavor(nc, undefined)).toBe(nc);
    expect(noticeForFlavor(nc, "server")).toBe(nc);
    const nr = previewNoticeView({ error: "needs_reentry" });
    expect(noticeForFlavor(nr, "cloud")).toBe(nr);
  });
});

describe("192 từ hộp log về đúng ô", () => {
  it("ô cần sửa theo mã chặn đầu tiên; dòng không bị chặn thì không có", () => {
    const fieldOf = (blocks: LogLineCheckDto["blocks"]) =>
      selectionView({ ...PREVIEW, lines: [line(9, "2026-12-11", "SM-1", 30, "x", { blocks })] }, {}).groups[0]!.lines[0]!.editField;
    expect(fieldOf([])).toBeNull();
    expect(fieldOf(["duration_missing"])).toBe("duration");
    expect(fieldOf(["description_missing"])).toBe("description");
    expect(fieldOf(["ticket_not_found"])).toBe("ticket");
    expect(fieldOf(["ticket_missing", "duration_missing"])).toBe("ticket");
  });

});

describe("203: thẻ ngày của hộp", () => {
  const base = PREVIEW.lines[0]!;
  const dayOf = (date: string, lines: LogBatchPreviewDto["lines"], today = "2026-12-11") =>
    selectionView({ ...PREVIEW, today, days: [{ date, version: 1, loggableMinutes: 0, loggableLines: 0, blockedLines: 0 }], lines }, {}).days[0]!;
  const lines = [
    { ...base, entryId: 1, date: "2026-12-11", blocks: [], duplicates: [] },
    { ...base, entryId: 2, date: "2026-12-11", blocks: ["ticket_missing" as const], duplicates: [] },
  ];

  it("hôm nay: nút một bấm, mọi dòng kể cả bị chặn", () => {
    expect(dayOf("2026-12-11", lines)).toMatchObject({ relative: "today", entryIds: [1, 2], canMoveToYesterday: true });
  });
  it("relative theo today của preview; ngày khác hôm nay không có nút một bấm", () => {
    expect(dayOf("2026-12-11", lines, "2026-12-12")).toMatchObject({ relative: "yesterday", canMoveToYesterday: false });
    expect(dayOf("2026-12-11", lines, "2026-12-20")).toMatchObject({ relative: null, canMoveToYesterday: false });
  });
  it("có dòng cảnh báo trùng thì ẩn nút một bấm", () => {
    const dup = { worklogId: "1", startTime: "09:00", timeSpentSeconds: 60, source: "jira" as const, match: ["duration" as const] };
    expect(dayOf("2026-12-11", [{ ...lines[0]!, duplicates: [dup] }]).canMoveToYesterday).toBe(false);
  });
});

describe("206: dòng chưa rõ trong hộp log tay và nút Chưa có", () => {
  const MARKED: LogBatchPreviewDto = { ...PREVIEW, lines: PREVIEW.lines.map((l) => (l.entryId === 1 || l.entryId === 4 ? { ...l, uncertain: true as const } : l)) };

  it("xem trước đọc được uncertain; giá trị lạ là hỏng", () => {
    const read = previewReadOf({ status: 200, json: MARKED });
    expect(read.ok && read.preview.lines.filter((l) => l.uncertain).map((l) => l.entryId)).toEqual([1, 4]);
    expect(previewReadOf({ status: 200, json: { ...PREVIEW, lines: [{ ...PREVIEW.lines[0], uncertain: false }] } }).ok).toBe(false);
  });

  it("câu nhắc nêu ticket đã gửi (không có thì ticket của dòng), bỏ trùng; không ticket nào thì bỏ ngoặc", () => {
    const marked = (patch: (id: number) => object) =>
      selectionView({ ...PREVIEW, lines: PREVIEW.lines.map((l) => (l.blocks.length === 0 ? { ...l, uncertain: true as const, ...patch(l.entryId) } : l)) }, {}).uncertainText;
    const n = PREVIEW.lines.filter((l) => l.blocks.length === 0).length;
    expect(n).toBeGreaterThan(1);
    expect(marked(() => ({ logTicket: "SM-9", uncertainTicket: "SM-2" }))).toBe(`${n} dòng chưa rõ đã ghi chưa (SM-2), kiểm trên Jira trước khi log.`);
    expect(marked((id) => ({ logTicket: `SM-${id}` }))).toMatch(/\(SM-\d+(, SM-\d+)+\)/);
    expect(marked(() => ({ logTicket: null }))).toBe(`${n} dòng chưa rõ đã ghi chưa, kiểm trên Jira trước khi log.`);
    const read = previewReadOf({ status: 200, json: { ...PREVIEW, lines: [{ ...PREVIEW.lines[0], uncertain: true, uncertainTicket: "SM-2" }] } });
    expect(read.ok && read.preview.lines[0]?.uncertainTicket).toBe("SM-2");
  });

  it("dòng vẫn được chọn, có nhãn; câu nhắc đếm dòng sẽ log (không tính dòng bị chặn)", () => {
    const v = selectionView(MARKED, {});
    expect(v.uncertainText).toBe(`1 dòng chưa rõ đã ghi chưa (${PREVIEW.lines[0]!.logTicket}), kiểm trên Jira trước khi log.`);
    expect(v.groups.flatMap((g) => g.lines).filter((l) => l.uncertain).map((l) => l.entryId).sort()).toEqual([1, 4]);
    expect(v.payload!.entryIds).toContain(1);
    expect(selectionView(PREVIEW, {}).uncertainText).toBeNull();
  });

  it("ba câu lỗi của Chưa có theo trả lời của app", () => {
    const say = (status: number | null, error?: string) => {
      const outcome = confirmOutcomeOf(status === null ? null : { status, json: { error } });
      return outcome === "ok" ? null : confirmErrorText(outcome);
    };
    expect(say(200)).toBeNull();
    expect(say(409, "batch_in_progress")).toBe("App đang log, chưa bỏ được dấu. Thử lại sau một lát.");
    expect(say(409, "draft_changed")).toBe("Nháp vừa đổi, chưa bỏ được dấu. Thử lại.");
    expect(say(500)).toBe("Chưa bỏ được dấu. Thử lại.");
    expect(say(null)).toBe("Chưa bỏ được dấu. Thử lại.");
  });
});
