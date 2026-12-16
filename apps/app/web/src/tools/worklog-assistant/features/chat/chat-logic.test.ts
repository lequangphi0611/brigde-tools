import { describe, expect, it } from "vitest";
import { draftDayReadOf, parseChat, saveDraftOutcomeOf, turnOutcomeOf, type ChatMessageDto } from "./api.ts";
import { formatWorklogDuration } from "../day/index.ts";
import { aiNoticeView, answerLinkView, canSend, countView, ddmm, loggedRowView, loggedTotalText, loggedTruncatedText, openDraftDate, tableRowView, tableTotalText, turnErrorView } from "./chat-logic.ts";

const ready = { ai: "ready" as const, pending: false, boardDirty: false, hasBoardDate: true, text: "sửa form 1h" };

describe("Gửi (095 AC-15)", () => {
  it("bật khi AI sẵn sàng, không chờ, bảng sạch, chữ 1–2000", () => {
    expect(canSend(ready)).toBe(true);
    expect(canSend({ ...ready, text: "a".repeat(2000) })).toBe(true);
  });
  it.each([
    ["ai không ready", { ai: "key_not_set" as const }],
    ["chưa tải chat", { ai: null }],
    ["đang chờ AI", { pending: true }],
    ["bảng nháp bẩn", { boardDirty: true }],
    ["chưa biết ngày của bảng", { hasBoardDate: false }],
    ["chữ rỗng", { text: "  \n " }],
    ["quá 2000", { text: "a".repeat(2001) }],
  ])("vô hiệu khi %s", (_label, patch) => {
    expect(canSend({ ...ready, ...patch })).toBe(false);
  });
  it("bộ đếm: N / 2000, quá thì · quá M", () => {
    expect(countView("a".repeat(2000))).toEqual({ count: 2000, over: false, text: "2000 / 2000" });
    expect(countView("a".repeat(2001))).toEqual({ count: 2001, over: true, text: "2001 / 2000 · quá 1" });
    expect(countView("😀").count).toBe(1);
  });
});

describe("lỗi lượt theo mã (UI-3)", () => {
  it("key_rejected, access_denied, ai_unavailable → Notice có/không nút tới /account/ai-key", () => {
    expect(turnErrorView({ error: "ai_failed", reason: "key_rejected" })).toEqual({ kind: "notice", reason: "key_rejected" });
    expect(turnErrorView({ error: "ai_failed", reason: "access_denied" })).toEqual({ kind: "notice", reason: "access_denied" });
    expect(turnErrorView({ error: "ai_unavailable", reason: "base_url_not_set" })).toEqual({ kind: "notice", reason: "base_url_not_set" });
    expect(aiNoticeView("key_rejected")).toMatchObject({ title: "AI từ chối key của bạn", keyLink: true });
    expect(aiNoticeView("key_not_set").keyLink).toBe(true);
    // 114: key_not_set = không key riêng và không key chung dùng được (không còn "không dùng key của app").
    expect(aiNoticeView("key_not_set")).toMatchObject({
      title: "Chưa có key AI của bạn",
      body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin.",
    });
    expect(aiNoticeView("key_needs_reentry").keyLink).toBe(true);
    expect(aiNoticeView("base_url_not_set").keyLink).toBe(false);
    expect(aiNoticeView("base_url_needs_reentry").keyLink).toBe(false);
  });
  it("lỗi AI khác → câu dưới ô soạn với data-reason", () => {
    expect(turnErrorView({ error: "ai_failed", reason: "timeout" })).toEqual({ kind: "error", error: "ai_failed", reason: "timeout", text: "AI chưa trả lời trong 60 giây nên chưa đổi gì. Gửi lại, hoặc kể ngắn hơn." });
    expect(turnErrorView({ error: "ai_failed", reason: "bad_output" })).toMatchObject({ reason: "bad_output", text: "AI trả kết quả không dùng được nên chưa đổi gì trong nháp. Gửi lại, hoặc nói rõ hơn." });
  });
  it("future_date nêu ngày dd/MM, không reason; các mã khác đúng câu", () => {
    expect(turnErrorView({ error: "future_date", dates: ["2026-12-12", "2026-12-13"] })).toEqual({
      kind: "error",
      error: "future_date",
      text: "AI định ghi vào ngày chưa tới (12/12, 13/12) nên chưa đổi gì. Nói rõ ngày rồi gửi lại.",
    });
    expect(turnErrorView({ error: "too_many_entries", date: "2026-12-11", max: 30 })).toMatchObject({ text: "Ngày 11/12 sẽ quá 30 dòng nháp nên chưa đổi gì. Gộp bớt dòng rồi gửi lại." });
    expect(turnErrorView({ error: "message_too_long", max: 2000 })).toMatchObject({ text: "Tin dài quá 2000 ký tự." });
    expect(turnErrorView({ error: "app_error" })).toMatchObject({ text: "Không gửi được tin. App không phản hồi: kiểm tra app còn chạy rồi thử lại." });
  });
});

describe("bảng trong chat (ảnh chụp)", () => {
  it("dòng: dd/MM, — khi trống, Thiếu giờ, trạng thái + phần muted", () => {
    expect(tableRowView({ entryId: 2, date: "2026-12-11", logTicket: "XY-9", workRef: null, durationMinutes: null, description: "Review PR", change: "added", ticketSource: "user" })).toEqual({
      date: "11/12",
      ticket: "XY-9",
      outside: false,
      ref: "—",
      duration: null,
      description: "Review PR",
      status: "Nháp",
      suffix: "· mới",
    });
    expect(tableRowView({ entryId: 1, date: "2026-12-11", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "x", change: "deleted", ticketSource: "rules" })).toMatchObject({ status: "Đã xoá", suffix: null, duration: "1h 30m" });
    expect(tableRowView({ entryId: 3, date: "2026-12-10", logTicket: "QQ-5", workRef: null, durationMinutes: 60, description: "x", change: "updated", ticketSource: "outside" })).toMatchObject({ outside: true, suffix: "· đã sửa" });
  });
  it("dòng Tổng: có / không có giờ đã log", () => {
    expect(tableTotalText({ date: "2026-12-11", draftMinutes: 90, loggedSeconds: 7200 })).toBe("Tổng 11/12: 3h 30m (đã log 2h + nháp 1h 30m)");
    expect(tableTotalText({ date: "2026-12-10", draftMinutes: 60, loggedSeconds: null })).toBe("Tổng 10/12: nháp 1h, chưa gồm giờ đã log");
  });
  it("Xem nháp hiện tại: focusDate, không có thì ngày của dòng Tổng đầu", () => {
    const m: ChatMessageDto = { id: 2, role: "assistant", text: "x", createdAt: "", createdTime: "10:00", focusDate: "2026-12-10" };
    expect(openDraftDate(m)).toBe("2026-12-10");
    expect(openDraftDate({ ...m, focusDate: null, table: { snapshotAt: "", rows: [], totals: [{ date: "2026-12-09", draftMinutes: 0, loggedSeconds: null }] } })).toBe("2026-12-09");
    expect(ddmm("2026-01-05")).toBe("05/01");
  });
});

describe("ánh xạ phản hồi API", () => {
  it("GET /chat: ai, ruleSet, tin user/assistant (bảng tuỳ chọn); sai dạng → null", () => {
    const chat = parseChat({
      ai: "ready",
      ruleSet: { ruleSetId: 1, version: 1 },
      messages: [
        { id: 1, role: "user", text: "a", createdAt: "2026-12-11T03:00:00.000Z", createdTime: "10:00" },
        { id: 2, role: "assistant", text: "b", createdAt: "2026-12-11T03:00:00.000Z", createdTime: "10:00", kind: "clarify", focusDate: null },
      ],
    });
    expect(chat?.messages).toHaveLength(2);
    expect(chat?.messages[1]).toMatchObject({ kind: "clarify", focusDate: null });
    expect(parseChat({ ai: "nope", ruleSet: null, messages: [] })).toBeNull();
    expect(parseChat({ ai: "ready", ruleSet: null, messages: [{ id: "1" }] })).toBeNull();
  });
  it("POST /chat/messages: 200, các mã lỗi, mã lạ → app_error", () => {
    expect(turnOutcomeOf({ status: 200, json: { messages: [], focusDate: null, changedDates: [] } })).toEqual({ ok: true, messages: [], focusDate: null, changedDates: [] });
    expect(turnOutcomeOf({ status: 422, json: { error: "future_date", dates: ["2026-12-12"] } })).toEqual({ ok: false, failure: { error: "future_date", dates: ["2026-12-12"] } });
    expect(turnOutcomeOf({ status: 502, json: { error: "ai_failed", reason: "timeout" } })).toEqual({ ok: false, failure: { error: "ai_failed", reason: "timeout" } });
    expect(turnOutcomeOf({ status: 409, json: { error: "ai_unavailable", reason: "key_not_set" } })).toEqual({ ok: false, failure: { error: "ai_unavailable", reason: "key_not_set" } });
    expect(turnOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ ok: false, failure: { error: "app_error" } });
    expect(turnOutcomeOf(null)).toEqual({ ok: false, failure: { error: "app_error" } });
  });
  it("GET /drafts và PUT /drafts/:date", () => {
    const day = { date: "2026-12-11", today: "2026-12-11", version: 0, entries: [] };
    expect(draftDayReadOf({ status: 200, json: day })).toEqual({ kind: "ok", day });
    expect(draftDayReadOf({ status: 400, json: { error: "invalid_date" } })).toEqual({ kind: "invalid_date" });
    expect(draftDayReadOf({ status: 500, json: null })).toEqual({ kind: "app_error" });
    expect(saveDraftOutcomeOf({ status: 200, json: { changed: true, ...day } })).toEqual({ kind: "ok", changed: true, day });
    expect(saveDraftOutcomeOf({ status: 400, json: { error: "invalid_draft", issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }] } })).toEqual({
      kind: "invalid_draft",
      issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }],
    });
    expect(saveDraftOutcomeOf({ status: 409, json: { error: "version_conflict", current: { version: 2 } } })).toEqual({ kind: "version_conflict", version: 2 });
  });
});

describe("101 câu trả lời câu hỏi (AC-11 web)", () => {
  const row = { date: "2026-12-09", startTime: "08:15", issueKey: "HA-3", issueSummary: null, seconds: 5_400, issueUrl: "https://jira.test/browse/HA-3" };
  const table = { snapshotAt: "2026-12-11T03:00:00.000Z", rows: [row], totalSeconds: 48_600, count: 4, shown: 4 };
  const answer = { type: "worklogs", status: "answered", link: null, range: { from: "2026-12-07", to: "2026-12-11" }, logged: table };
  const msg = (extra: Record<string, unknown>) => ({ id: 2, role: "assistant", text: "Từ 07/12…", createdAt: "2026-12-11T03:00:00.000Z", createdTime: "10:00", kind: "question", focusDate: null, ...extra });

  it("link → nhãn + đích (rules, jira_connection, calendar, null)", () => {
    expect(answerLinkView("rules")).toEqual({ link: "rules", label: "Mở Bộ rule log work", to: "/worklog-assistant/rules" });
    expect(answerLinkView("jira_connection")).toEqual({ link: "jira_connection", label: "Mở trang Kết nối Jira", to: "/worklog-assistant" });
    expect(answerLinkView("calendar")).toEqual({ link: "calendar", label: "Mở Lịch worklog", to: "/worklog-assistant/calendar" });
    expect(answerLinkView(null)).toBeNull();
  });

  it("tổng bảng qua formatWorklogDuration; ghi chú cắt chỉ khi shown < count; dòng: dd/MM, HH:mm, giờ, tiêu đề null → —, Đã log", () => {
    expect(loggedTotalText(table)).toBe(`Tổng: ${formatWorklogDuration(48_600)} (4 worklog)`);
    expect(loggedTotalText(table)).toBe("Tổng: 13h 30m (4 worklog)");
    expect(loggedTruncatedText(table)).toBeNull();
    expect(loggedTruncatedText({ ...table, count: 73, shown: 50 })).toBe("Bảng hiện 50 trên 73 worklog.");
    expect(loggedRowView(row)).toEqual({ date: "09/12", start: "08:15", ticket: "HA-3", duration: "1h 30m", summary: "—", description: null, status: "Đã log" });
    expect(loggedRowView({ ...row, issueSummary: "Bảo trì" }).summary).toBe("Bảo trì");
    expect(loggedRowView({ ...row, description: "Review PR\nvà họp" }).description).toBe("Review PR\nvà họp");
  });

  it("parseChat: tin câu hỏi có answer (reason tuỳ chọn, logged null hoặc bảng); answer sai dạng → null", () => {
    const chat = parseChat({ ai: "ready", ruleSet: null, messages: [msg({ answer }), msg({ id: 3, answer: { ...answer, status: "jira_unavailable", reason: "not_connected", link: "jira_connection", logged: null } })] });
    expect(chat?.messages[0]?.answer).toEqual(answer);
    expect(chat?.messages[1]?.answer).toMatchObject({ reason: "not_connected", link: "jira_connection", logged: null });
    // 113 D-5: description tuỳ chọn của dòng (vắng thì không có khoá).
    const withDesc = { ...answer, logged: { ...table, rows: [{ ...row, description: "Sửa form\nđăng nhập" }, row] } };
    const rows = parseChat({ ai: "ready", ruleSet: null, messages: [msg({ answer: withDesc })] })?.messages[0]?.answer?.logged?.rows;
    expect(rows?.[0]?.description).toBe("Sửa form\nđăng nhập");
    expect(Object.keys(rows?.[1] ?? {})).not.toContain("description");
    for (const bad of [
      { ...answer, type: "boss" },
      { ...answer, status: "ok" },
      { ...answer, reason: "x" },
      { ...answer, link: "home" },
      { ...answer, range: { from: "07/12", to: "2026-12-11" } },
      { ...answer, logged: { ...table, rows: [{ ...row, issueUrl: "javascript:alert(1)" }] } },
      { ...answer, logged: { ...table, totalSeconds: "1" } },
      { ...answer, logged: { ...table, rows: [{ ...row, description: null }] } },
      { ...answer, logged: { ...table, rows: [{ ...row, description: 7 }] } },
    ]) {
      expect(parseChat({ ai: "ready", ruleSet: null, messages: [msg({ answer: bad })] }), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("115 Notice shared_key_off (UI-2)", () => {
  it("GET /chat và 409 ai_unavailable nhận lý do shared_key_off", () => {
    expect(parseChat({ ai: "shared_key_off", ruleSet: null, messages: [] })).toMatchObject({ ai: "shared_key_off" });
    expect(turnOutcomeOf({ status: 409, json: { error: "ai_unavailable", reason: "shared_key_off" } })).toEqual({
      ok: false,
      failure: { error: "ai_unavailable", reason: "shared_key_off" },
    });
    expect(turnErrorView({ error: "ai_unavailable", reason: "shared_key_off" })).toEqual({ kind: "notice", reason: "shared_key_off" });
  });
  it("tiêu đề, thân nguyên văn; có nút tới trang Key AI (073 D-10)", () => {
    expect(aiNoticeView("shared_key_off")).toEqual({
      reason: "shared_key_off",
      title: "Key chung không dùng cho Worklog Assistant",
      body: "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI để bắt đầu, hoặc báo admin.",
      keyLink: true,
    });
  });
});
