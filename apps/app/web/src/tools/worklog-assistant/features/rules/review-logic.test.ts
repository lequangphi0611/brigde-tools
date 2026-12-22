import { afterEach, describe, expect, it, vi } from "vitest";
import { instructionReviewOutcomeOf, reviewInstruction, type RuleSetDetailDto } from "./api.ts";
import { canImprove, canUseProposal, proposalValue, reviewPassed, reviewViewOf, type ReviewPhase } from "./review-logic.ts";
import { reviewCopy } from "./rules-copy.ts";
import { editorStateOf, errorsFor, INSTRUCTION_FIELD, isDirty, payloadOf, rulesReducer, sourceOfDetail, type RulesEditorState } from "./rules-logic.ts";

/** 098 AC-11: logic web của "Cải thiện instruction bằng AI" (nút, view hộp theo response, "Dùng bản này", 400 invalid_rule_set). */

const ROWS: RuleSetDetailDto["rows"] = [
  {
    project: "Ops",
    kind: "A",
    defaultLogTicket: null,
    workTypeTickets: [],
    signals: { jiraPrefixes: [], repos: [], keywords: [] },
    referencePatterns: ["OPS-{số}"],
  },
];
const INSTR_V = "Comment: [{ticket}] mô tả ngắn";

const detail = (p: Partial<RuleSetDetailDto> = {}): RuleSetDetailDto => ({
  id: 7,
  name: "Bộ rule 1",
  active: true,
  version: 1,
  savedAt: "2026-12-11T03:00:00.000Z",
  rows: ROWS,
  instruction: INSTR_V,
  ...p,
});
const fresh = (): RulesEditorState => editorStateOf(sourceOfDetail(detail()));
const done = (o: Parameters<typeof reviewPassed>[0]): ReviewPhase => {
  if (o.kind === "invalid") throw new Error("invalid không mở hộp");
  return { phase: "done", outcome: o };
};
const finding = (kind: "missing" | "contradiction" | "vague" | "table_gap", project: string | null = null) => ({ kind, text: `vấn đề ${kind}`, project });

describe("098 AC-11 nút cải thiện", () => {
  it("vô hiệu khi normalizeInstruction(ô) rỗng (chỉ khoảng trắng/dòng trống); bật khi có chữ", () => {
    expect(canImprove("")).toBe(false);
    expect(canImprove("   \n  \r\n\t")).toBe(false);
    expect(canImprove(" a ")).toBe(true);
  });
});

describe("098 AC-11 Dùng bản này", () => {
  it("đặt instruction = normalizeInstruction(đề xuất), không đổi rows, dirty như 094; lỗi ô Instruction mất", () => {
    const s0 = fresh();
    const s1 = rulesReducer(s0, { type: "use_proposal", value: "  Dòng 1\r\n\r\nDòng 2\n" });
    expect(s1.instruction).toBe("Dòng 1\n\nDòng 2");
    expect(proposalValue("  Dòng 1\r\n\r\nDòng 2\n")).toBe("Dòng 1\n\nDòng 2");
    expect(s1.form).toBe(s0.form);
    expect(isDirty(s1)).toBe(true);
    expect(s1.saved).toBeNull();
    // Dùng một đề xuất bằng đúng bản gốc → không bẩn.
    expect(isDirty(rulesReducer(s0, { type: "use_proposal", value: ` ${INSTR_V} ` }))).toBe(false);
    const withError = rulesReducer(s0, { type: "review_invalid", issues: [{ path: "instruction", code: "too_long" }], sent: s0.form });
    expect(errorsFor(withError.errors, INSTRUCTION_FIELD)).toHaveLength(1);
    expect(errorsFor(rulesReducer(withError, { type: "use_proposal", value: "ngắn" }).errors, INSTRUCTION_FIELD)).toHaveLength(0);
  });

  it("vô hiệu khi đề xuất (sau chuẩn hoá) rỗng", () => {
    expect(canUseProposal("  \n ")).toBe(false);
    expect(canUseProposal("x")).toBe(true);
  });
});

describe("098 AC-11 400 invalid_rule_set", () => {
  it("lỗi theo ô bằng fieldErrorsOf như khi lưu, câu 'AI chưa xem được' thay câu 'chưa lưu'; form không đổi", () => {
    const s0 = rulesReducer(fresh(), { type: "set_row_field", rowKey: fresh().form[0]!.key, field: "project", value: "" });
    const s1 = rulesReducer(s0, { type: "review_invalid", issues: [{ path: "rows.0.project", code: "required" }], sent: s0.form });
    expect(s1.errors).toHaveLength(1);
    expect(s1.errors[0]).toMatchObject({ code: "required" });
    expect(s1.reviewBlocked).toBe(true);
    expect(s1.form).toBe(s0.form);
    expect(s1.instruction).toBe(s0.instruction);
    // Lần xem lại sau qua được bước kiểm bảng: câu và lỗi cũ mất. Lưu (kể cả bị chặn) cũng đưa về câu "chưa lưu".
    const passed = rulesReducer(s1, { type: "review_passed" });
    expect(passed.errors).toEqual([]);
    expect(passed.reviewBlocked).toBe(false);
    const clean = fresh();
    expect(rulesReducer(clean, { type: "review_passed" })).toBe(clean);
    const saveInvalid = rulesReducer(s1, { type: "save_result", sent: s0.form, sentInstruction: s0.instruction, outcome: { kind: "invalid", issues: [{ path: "rows.0.project", code: "required" }] } });
    expect(saveInvalid.reviewBlocked).toBe(false);
    expect(rulesReducer(s1, { type: "discard" }).reviewBlocked).toBe(false);
  });

  it("reviewPassed: kết quả, Notice, lỗi gọi AI; không tính instruction_empty và app_error", () => {
    expect(reviewPassed({ kind: "result", instruction: "x", findings: [], rewrite: null })).toBe(true);
    expect(reviewPassed({ kind: "ai_unavailable", reason: "key_not_set" })).toBe(true);
    expect(reviewPassed({ kind: "error", reason: "timeout" })).toBe(true);
    expect(reviewPassed({ kind: "error", reason: "instruction_empty" })).toBe(false);
    expect(reviewPassed({ kind: "error", reason: "app_error" })).toBe(false);
    expect(reviewPassed({ kind: "invalid", issues: [] })).toBe(false);
  });
});

describe("098 AC-11 thân request", () => {
  it("đúng hai khoá {instruction, rows}; rows như PUT /rules; instruction nguyên văn ô", async () => {
    const s = rulesReducer(fresh(), { type: "set_instruction", value: "  gõ dở \n" });
    const rows = payloadOf(s.base.version, s.form).rows;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ instruction: "gõ dở", findings: [], rewrite: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await reviewInstruction({ instruction: s.instruction, rows }, new AbortController().signal);
    expect(out).toEqual({ kind: "result", instruction: "gõ dở", findings: [], rewrite: null });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/worklog-assistant/rules/instruction-review");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ instruction: "  gõ dở \n", rows: ROWS });
    expect(Object.keys(JSON.parse(init.body as string))).toEqual(["instruction", "rows"]);
  });

  it("mạng hỏng / huỷ → app_error, không ném", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("aborted", "AbortError"))));
    expect(await reviewInstruction({ instruction: "x", rows: [] }, new AbortController().signal)).toEqual({ kind: "error", reason: "app_error" });
  });

  afterEach(() => vi.unstubAllGlobals());
});

describe("098 AC-11 ánh xạ response → kết quả", () => {
  it("200 → result; finding sai dạng → app_error", () => {
    const body = { instruction: "a", findings: [finding("missing"), finding("table_gap", "Ops")], rewrite: "b" };
    expect(instructionReviewOutcomeOf({ status: 200, json: body })).toEqual({ kind: "result", ...body });
    expect(instructionReviewOutcomeOf({ status: 200, json: { ...body, findings: [{ kind: "lạ", text: "x", project: null }] } })).toEqual({ kind: "error", reason: "app_error" });
    expect(instructionReviewOutcomeOf({ status: 200, json: { instruction: "a", findings: [] } })).toEqual({ kind: "error", reason: "app_error" });
  });

  it("400: invalid_rule_set → invalid; instruction_empty → error; invalid_input → app_error", () => {
    expect(instructionReviewOutcomeOf({ status: 400, json: { error: "invalid_rule_set", issues: [{ path: "rows.0.project", code: "required" }] } })).toEqual({
      kind: "invalid",
      issues: [{ path: "rows.0.project", code: "required" }],
    });
    expect(instructionReviewOutcomeOf({ status: 400, json: { error: "instruction_empty" } })).toEqual({ kind: "error", reason: "instruction_empty" });
    expect(instructionReviewOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ kind: "error", reason: "app_error" });
  });

  it("409 ai_unavailable → Notice; 502 key_rejected/access_denied → Notice; 502 khác → error (lạ → failed); còn lại → app_error", () => {
    for (const reason of ["key_not_set", "key_needs_reentry", "base_url_not_set", "base_url_needs_reentry"] as const) {
      expect(instructionReviewOutcomeOf({ status: 409, json: { error: "ai_unavailable", reason } })).toEqual({ kind: "ai_unavailable", reason });
    }
    expect(instructionReviewOutcomeOf({ status: 502, json: { error: "ai_failed", reason: "key_rejected" } })).toEqual({ kind: "ai_unavailable", reason: "key_rejected" });
    expect(instructionReviewOutcomeOf({ status: 502, json: { error: "ai_failed", reason: "access_denied" } })).toEqual({ kind: "ai_unavailable", reason: "access_denied" });
    for (const reason of ["timeout", "rate_limited", "unreachable", "bad_output", "failed", "aborted"] as const) {
      expect(instructionReviewOutcomeOf({ status: 502, json: { error: "ai_failed", reason } })).toEqual({ kind: "error", reason });
    }
    expect(instructionReviewOutcomeOf({ status: 502, json: { error: "ai_failed", reason: "mới" } })).toEqual({ kind: "error", reason: "failed" });
    expect(instructionReviewOutcomeOf({ status: 500, json: { error: "internal" } })).toEqual({ kind: "error", reason: "app_error" });
    expect(instructionReviewOutcomeOf({ status: 403, json: { error: "forbidden" } })).toEqual({ kind: "error", reason: "app_error" });
    expect(instructionReviewOutcomeOf(null)).toEqual({ kind: "error", reason: "app_error" });
  });
});

describe("098 AC-11 view hộp thoại", () => {
  it("đang chờ", () => {
    expect(reviewViewOf({ phase: "loading" })).toEqual({ state: "loading", description: reviewCopy.desc.loading });
  });

  it("có vấn đề + bản viết lại: danh sách (nhãn chữ), Hiện tại, Đề xuất, 'Bỏ', mô tả dài; table_gap → câu gợi ý bảng", () => {
    const v = reviewViewOf(done({ kind: "result", instruction: "gốc", findings: [finding("contradiction"), finding("table_gap", "Ops")], rewrite: "mới" }));
    expect(v).toMatchObject({
      state: "result",
      description: reviewCopy.desc.withProposal,
      tableHint: true,
      findingsEmpty: false,
      noFindings: false,
      noRewrite: false,
      current: "gốc",
      proposal: "mới",
      discardLabel: "Bỏ",
    });
    if (v.state !== "result") throw new Error();
    expect(v.findings.map((f) => f.label)).toEqual(["Mâu thuẫn", "Bảng ánh xạ"]);
    expect(v.findings[1]?.project).toBe("Ops");
  });

  it("rewrite null → không có Đề xuất, câu 'không đề xuất bản khác', 'Đóng', mô tả ngắn", () => {
    const v = reviewViewOf(done({ kind: "result", instruction: "gốc", findings: [finding("vague")], rewrite: null }));
    expect(v).toMatchObject({ state: "result", description: reviewCopy.desc.short, proposal: null, noRewrite: true, tableHint: false, current: "gốc", discardLabel: "Đóng" });
  });

  it("không vấn đề + có bản viết lại → câu 'không nêu vấn đề cụ thể'", () => {
    const v = reviewViewOf(done({ kind: "result", instruction: "gốc", findings: [], rewrite: "mới" }));
    expect(v).toMatchObject({ findingsEmpty: true, noFindings: false, noRewrite: false, current: "gốc", proposal: "mới" });
  });

  it("không vấn đề + không bản viết lại → chỉ câu không thấy vấn đề (không Hiện tại)", () => {
    const v = reviewViewOf(done({ kind: "result", instruction: "gốc", findings: [], rewrite: null }));
    expect(v).toMatchObject({ noFindings: true, findingsEmpty: false, noRewrite: false, current: null, proposal: null, discardLabel: "Đóng" });
  });

  it("lỗi: câu theo lý do + Thử lại; instruction_empty không Thử lại", () => {
    expect(reviewViewOf(done({ kind: "error", reason: "timeout" }))).toMatchObject({ state: "error", reason: "timeout", text: reviewCopy.error.timeout, retry: true });
    expect(reviewViewOf(done({ kind: "error", reason: "app_error" }))).toMatchObject({ retry: true, text: reviewCopy.error.app_error });
    expect(reviewViewOf(done({ kind: "error", reason: "instruction_empty" }))).toMatchObject({ retry: false });
  });

  it("Notice D-10: key_* và key_rejected/access_denied có link Key AI; base_url_* không link", () => {
    for (const reason of ["key_not_set", "key_needs_reentry", "key_rejected", "access_denied"] as const) {
      expect(reviewViewOf(done({ kind: "ai_unavailable", reason }))).toMatchObject({ state: "ai-unavailable", reason, keyLink: true, title: reviewCopy.notice[reason].title });
    }
    for (const reason of ["base_url_not_set", "base_url_needs_reentry"] as const) {
      expect(reviewViewOf(done({ kind: "ai_unavailable", reason }))).toMatchObject({ state: "ai-unavailable", reason, keyLink: false });
    }
  });
});

describe("114 Notice key_not_set của Cải thiện instruction", () => {
  it("thân nói chưa có key riêng và chưa có key chung; giữ tiêu đề", () => {
    expect(reviewCopy.notice.key_not_set).toEqual({
      title: "Chưa có key AI của bạn",
      body: "Bạn chưa lưu key AI riêng và app chưa có key chung dùng được. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin.",
    });
  });
});

describe("115 Notice shared_key_off của Cải thiện instruction (UI-2)", () => {
  it("409 ai_unavailable shared_key_off → Notice có link Key AI, copy nguyên văn", () => {
    expect(instructionReviewOutcomeOf({ status: 409, json: { error: "ai_unavailable", reason: "shared_key_off" } })).toEqual({ kind: "ai_unavailable", reason: "shared_key_off" });
    expect(reviewViewOf(done({ kind: "ai_unavailable", reason: "shared_key_off" }))).toMatchObject({
      state: "ai-unavailable",
      reason: "shared_key_off",
      keyLink: true,
      title: "Key chung không dùng cho Worklog Assistant",
      body: "Admin đã tắt key chung của app cho Worklog Assistant, và bạn chưa lưu key AI riêng. Lưu key ở trang Key AI rồi thử lại, hoặc báo admin.",
    });
  });
});
