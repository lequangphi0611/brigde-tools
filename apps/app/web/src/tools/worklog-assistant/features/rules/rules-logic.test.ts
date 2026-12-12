import { afterEach, describe, expect, it } from "vitest";
import { parseRulesResponse, saveRulesOutcomeOf, worklogRulesQueryKey, type RuleSetDto } from "./api.ts";
import {
  baseOf,
  conflictBody,
  emptyRow,
  emptyWorkType,
  errorsFor,
  errorText,
  fieldErrorsOf,
  formOf,
  headerText,
  initialEditorState,
  isDirty,
  linesOf,
  MAX_ROWS,
  pageStateOf,
  payloadOf,
  rowFieldId,
  ROWS_FIELD,
  rulesReducer,
  sameForm,
  savedVisible,
  textareaRows,
  vnTimeLabel,
  workTypeFieldId,
  type RulesEditorState,
} from "./rules-logic.ts";

const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

const V1: RuleSetDto = {
  id: 1,
  version: 1,
  savedAt: "2026-12-11T03:00:00.000Z",
  rows: [
    {
      project: "Sao Mai",
      kind: "B",
      defaultLogTicket: "SMLOG-1",
      workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }],
      signals: { jiraPrefixes: ["SM"], repos: ["sao-mai/web"], keywords: ["sao mai"] },
      referencePatterns: ["https://ghes.e2e.test/sao-mai/{tên}/issues/{số}", "sao-mai/{tên}#{số}"],
    },
    {
      project: "Core API",
      kind: "A",
      defaultLogTicket: null,
      workTypeTickets: [],
      signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] },
      referencePatterns: ["CORE-{số}"],
    },
  ],
};
const V2: RuleSetDto = { ...V1, version: 2, savedAt: "2026-12-11T04:30:00.000Z", rows: [...V1.rows, { ...V1.rows[1]!, project: "Ops", referencePatterns: ["OPS-{số}"] }] };

const edit = (s: RulesEditorState, index: number, field: "project" | "keywords" | "patterns" | "defaultLogTicket", value: string): RulesEditorState =>
  rulesReducer(s, { type: "set_row_field", rowKey: s.form[index]!.key, field, value });

describe("093 AC-14 form ↔ DTO", () => {
  it("query key bắt đầu bằng id tool", () => {
    expect(worklogRulesQueryKey).toEqual(["worklog-assistant", "rules"]);
  });

  it("DTO → form: danh sách nối bằng xuống dòng, ticket null → ô trống; form → thân: tách theo dòng, ô trống → []", () => {
    const form = formOf(V1);
    expect(form[0]).toMatchObject({ project: "Sao Mai", kind: "B", defaultLogTicket: "SMLOG-1", prefixes: "SM", keywords: "sao mai" });
    expect(form[0]!.patterns).toBe("https://ghes.e2e.test/sao-mai/{tên}/issues/{số}\nsao-mai/{tên}#{số}");
    expect(form[1]).toMatchObject({ defaultLogTicket: "", repos: "", keywords: "" });
    expect(payloadOf(1, form)).toEqual({ baseVersion: 1, rows: V1.rows });
    expect(formOf(null)).toEqual([]);
  });

  it("gửi nguyên các dòng, kể cả dòng trống; ticket mặc định trống hay chỉ khoảng trắng gửi null; dự án mới kiểu A", () => {
    const row = { ...emptyRow(), project: "  Sao Mai  ", keywords: "sao mai\n\nsao mai", defaultLogTicket: "  " };
    expect(row.kind).toBe("A");
    const body = payloadOf(null, [row]);
    expect(body.baseVersion).toBeNull();
    expect(body.rows[0]).toEqual({
      project: "  Sao Mai  ",
      kind: "A",
      defaultLogTicket: null,
      workTypeTickets: [],
      signals: { jiraPrefixes: [], repos: [], keywords: ["sao mai", "", "sao mai"] },
      referencePatterns: [],
    });
    expect(linesOf("a\n")).toEqual(["a", ""]);
    expect(linesOf("a\r\nb")).toEqual(["a", "b"]);
    expect(linesOf("")).toEqual([]);
  });

  it("so nội dung bỏ qua khoá client", () => {
    expect(sameForm(formOf(V1), formOf(V1))).toBe(true);
    expect(sameForm(formOf(V1), formOf(V2))).toBe(false);
  });

  it("số dòng của textarea tối thiểu 3", () => {
    expect(textareaRows("")).toBe(3);
    expect(textareaRows("a\nb\nc\nd")).toBe(4);
  });
});

describe("093 AC-14 lỗi theo path → ô, \"Dòng k\"", () => {
  const form = [...formOf(V1), { ...emptyRow(), project: "sao mai" }];
  const [sm, , third] = form;
  it("ánh xạ AC-4: ô một dòng và ô loại việc theo khoá client", () => {
    const withSecond = form.map((r, i) => (i === 0 ? { ...r, workTypes: [...r.workTypes, { ...emptyWorkType(), workType: "Họp", ticket: "SMLOG-3" }] } : r));
    const errors = fieldErrorsOf(
      [
        { path: "rows.0.defaultLogTicket", code: "log_ticket_required" },
        { path: "rows.0.workTypeTickets.0.ticket", code: "invalid_ticket" },
        { path: "rows.0.workTypeTickets.1.workType", code: "duplicate_work_type" },
        { path: "rows.2.project", code: "duplicate_project" },
      ],
      withSecond,
    );
    const r0 = withSecond[0]!;
    expect(errors.map((e) => [e.field, e.text])).toEqual([
      [rowFieldId(sm!.key, "defaultLogTicket"), "Dự án kiểu B cần ticket log mặc định."],
      [workTypeFieldId(r0.key, r0.workTypes[0]!.key, "ticket"), "Ticket không đúng dạng khoá Jira, vd ABC-123."],
      [workTypeFieldId(r0.key, r0.workTypes[1]!.key, "workType"), "Trùng với một loại việc phía trên của dự án này."],
      [rowFieldId(third!.key, "project"), "Trùng tên với một dự án phía trên."],
    ]);
  });

  it("ô nhiều dòng: lỗi theo phần tử có \"Dòng k\" (k = chỉ số + 1), lỗi cả ô không có", () => {
    const errors = fieldErrorsOf(
      [
        { path: "rows.0.referencePatterns", code: "too_many" },
        { path: "rows.0.referencePatterns.0", code: "pattern_no_placeholder" },
        { path: "rows.0.referencePatterns.5", code: "pattern_no_literal" },
        { path: "rows.1.signals.repos.2", code: "has_whitespace" },
        { path: "rows.1.signals.keywords", code: "too_many" },
        { path: "rows.1.signals.keywords.0", code: "too_long" },
        { path: "rows.1.referencePatterns", code: "patterns_required" },
      ],
      form,
    );
    const patterns0 = rowFieldId(sm!.key, "patterns");
    expect(errorsFor(errors, patterns0).map((e) => e.text)).toEqual([
      "Tối đa 10 mẫu.",
      "Dòng 1: Mẫu cần ít nhất một chỗ trống {số} hoặc {tên}.",
      "Dòng 6: Mẫu cần có ký tự cố định ngoài chỗ trống, vd ABC-{số}.",
    ]);
    const k1 = form[1]!.key;
    expect(errorsFor(errors, rowFieldId(k1, "repos")).map((e) => e.text)).toEqual(["Dòng 3: Repo không được có khoảng trắng."]);
    expect(errorsFor(errors, rowFieldId(k1, "keywords")).map((e) => e.text)).toEqual(["Tối đa 20 dòng.", "Dòng 1: Dài quá 100 ký tự."]);
    expect(errorsFor(errors, rowFieldId(k1, "patterns")).map((e) => e.text)).toEqual(["Cần ít nhất một mẫu tham chiếu."]);
  });

  it("rows, mã lạ, path không ứng ô nào (chỉ tính vào N)", () => {
    const errors = fieldErrorsOf(
      [
        { path: "rows", code: "too_many" },
        { path: "rows.0.kind", code: "bad" },
        { path: "rows.9.project", code: "required" },
        { path: "rows.0.project", code: "weird" },
      ],
      form,
    );
    expect(errors.map((e) => [e.field, e.text])).toEqual([
      [ROWS_FIELD, "Tối đa 50 dự án."],
      [null, "Giá trị không hợp lệ."],
      [null, "Không được để trống."],
      [rowFieldId(sm!.key, "project"), "Giá trị không hợp lệ."],
    ]);
  });

  it("câu required / too_long / too_many đổi theo ô", () => {
    expect(errorText("project", "required", null)).toBe("Nhập tên dự án.");
    expect(errorText("workType", "required", null)).toBe("Nhập loại việc.");
    expect(errorText("ticket", "required", null)).toBe("Nhập ticket cho loại việc này.");
    expect(errorText("defaultLogTicket", "required", null)).toBe("Không được để trống.");
    expect(errorText("repos", "too_long", 2)).toBe("Dòng 2: Dài quá 200 ký tự.");
    expect(errorText("patterns", "too_long", 1)).toBe("Dòng 1: Dài quá 300 ký tự.");
    expect(errorText("workTypes", "too_many", null)).toBe("Tối đa 20 loại việc.");
    expect(errorText("prefixes", "invalid_prefix", 1)).toBe("Dòng 1: Tiền tố bắt đầu bằng chữ cái, chỉ gồm chữ, số và _, tối đa 50 ký tự, vd ABC.");
    expect(errorText("project", "invalid_text", null)).toBe("Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại.");
  });
});

describe("093 AC-14 có thay đổi, lưu, xung đột, tải nền", () => {
  it("sửa ô → có thay đổi; sửa lại như cũ → sạch; Huỷ thay đổi về bản gốc", () => {
    const s0 = initialEditorState(V1);
    expect(isDirty(s0)).toBe(false);
    const s1 = edit(s0, 1, "project", "Core");
    expect(isDirty(s1)).toBe(true);
    expect(isDirty(edit(s1, 1, "project", "Core API"))).toBe(false);
    const s2 = rulesReducer(s1, { type: "discard" });
    expect(isDirty(s2)).toBe(false);
    expect(s2.base.version).toBe(1);
  });

  it("tải lại nền không bao giờ ghi đè form bẩn (cũng không đổi phiên bản gốc)", () => {
    const dirty = edit(initialEditorState(V1), 1, "project", "Core");
    const after = rulesReducer(dirty, { type: "background", ruleSet: V2 });
    expect(after).toBe(dirty);
    expect(after.base.version).toBe(1);
    expect(after.form[1]!.project).toBe("Core");
    expect(payloadOf(after.base.version, after.form).baseVersion).toBe(1);
  });

  it("200: form = bản server trả, phiên bản gốc đổi, câu đã lưu tới khi sửa lại", () => {
    const s0 = initialEditorState(null);
    expect(s0.base.version).toBeNull();
    const s1 = rulesReducer(s0, { type: "add_row", row: emptyRow() });
    expect(isDirty(s1)).toBe(true);
    const s2 = rulesReducer(rulesReducer(s1, { type: "save_start" }), { type: "save_result", sent: s1.form, outcome: { kind: "saved", changed: true, ruleSet: V1 } });
    expect(s2.base.version).toBe(1);
    expect(isDirty(s2)).toBe(false);
    expect(savedVisible(s2)).toBe(true);
    expect(s2.saved).toEqual({ version: 1, changed: true });
    expect(savedVisible(edit(s2, 0, "keywords", "x"))).toBe(false);
    expect(rulesReducer(s2, { type: "save_start" }).saved).toBeNull();
  });

  it("400: lỗi gắn ô; sửa ô mất lỗi của ô đó; xoá dự án mất lỗi của nó; form giữ nguyên", () => {
    const s0 = initialEditorState(V1);
    const s1 = edit(s0, 0, "defaultLogTicket", "");
    const s2 = rulesReducer(s1, {
      type: "save_result",
      sent: s1.form,
      outcome: {
        kind: "invalid",
        issues: [
          { path: "rows.0.defaultLogTicket", code: "log_ticket_required" },
          { path: "rows.1.referencePatterns.0", code: "pattern_no_placeholder" },
          { path: "rows.1.kind", code: "x" },
        ],
      },
    });
    expect(s2.errors).toHaveLength(3);
    expect(s2.form).toBe(s1.form);
    const s3 = edit(s2, 0, "defaultLogTicket", "SMLOG-1");
    expect(s3.errors.map((e) => e.path)).toEqual(["rows.1.referencePatterns.0", "rows.1.kind"]);
    const s4 = rulesReducer(s3, { type: "remove_row", rowKey: s3.form[1]!.key });
    expect(s4.errors.map((e) => e.path)).toEqual(["rows.1.kind"]);
    expect(rulesReducer(s4, { type: "discard" }).errors).toEqual([]);
  });

  it("đổi B → A: lỗi log_ticket_required của ô ticket mặc định dòng đó mất (đếm lỗi theo sau); lỗi khác giữ; A → B không đổi lỗi", () => {
    const s0 = initialEditorState(V1);
    const s1 = edit(edit(s0, 0, "defaultLogTicket", ""), 1, "defaultLogTicket", "x y");
    const s1b = rulesReducer(s1, { type: "set_kind", rowKey: s1.form[1]!.key, kind: "B" });
    const s2 = rulesReducer(s1b, {
      type: "save_result",
      sent: s1b.form,
      outcome: {
        kind: "invalid",
        issues: [
          { path: "rows.0.defaultLogTicket", code: "log_ticket_required" },
          { path: "rows.1.defaultLogTicket", code: "invalid_ticket" },
          { path: "rows.1.referencePatterns.0", code: "pattern_no_placeholder" },
        ],
      },
    });
    expect(s2.errors).toHaveLength(3);
    const s3 = rulesReducer(s2, { type: "set_kind", rowKey: s2.form[0]!.key, kind: "A" });
    expect(s3.form[0]!.kind).toBe("A");
    expect(s3.errors.map((e) => e.path)).toEqual(["rows.1.defaultLogTicket", "rows.1.referencePatterns.0"]);
    expect(errorsFor(s3.errors, rowFieldId(s3.form[0]!.key, "defaultLogTicket"))).toEqual([]);
    const s4 = rulesReducer(s3, { type: "set_kind", rowKey: s3.form[1]!.key, kind: "A" });
    expect(s4.errors.map((e) => e.path), "invalid_ticket không phải lỗi bắt buộc nên giữ").toEqual(["rows.1.defaultLogTicket", "rows.1.referencePatterns.0"]);
    expect(rulesReducer(s4, { type: "set_kind", rowKey: s4.form[0]!.key, kind: "B" }).errors).toBe(s4.errors);
  });

  it("409: Notice xung đột, form giữ; tải bản mới nhất → form = bản hiện hành; tải lỗi → reload_failed, Notice còn", () => {
    const s1 = edit(initialEditorState(V1), 1, "project", "Core");
    const s2 = rulesReducer(s1, { type: "save_result", sent: s1.form, outcome: { kind: "conflict", current: { version: 2, savedAt: V2.savedAt } } });
    expect(s2.conflict).toEqual({ current: { version: 2, savedAt: V2.savedAt } });
    expect(isDirty(s2)).toBe(true);
    const failed = rulesReducer(s2, { type: "reload_failed" });
    expect(failed.saveError).toBe("reload_failed");
    expect(failed.conflict).not.toBeNull();
    const s3 = rulesReducer(failed, { type: "reloaded", ruleSet: V2 });
    expect(s3.conflict).toBeNull();
    expect(s3.saveError).toBeNull();
    expect(s3.base.version).toBe(2);
    expect(isDirty(s3)).toBe(false);
    expect(s3.form.map((r) => r.project)).toEqual(["Sao Mai", "Core API", "Ops"]);
  });

  it("lỗi khác: app_error, mất ở lần lưu sau", () => {
    const s = rulesReducer(initialEditorState(V1), { type: "save_result", sent: [], outcome: { kind: "app_error" } });
    expect(s.saveError).toBe("app_error");
    expect(rulesReducer(s, { type: "save_start" }).saveError).toBeNull();
  });

  it("thêm/xoá loại việc; giới hạn 50 dự án", () => {
    const s0 = initialEditorState(V1);
    const key = s0.form[0]!.key;
    const wt = emptyWorkType();
    const s1 = rulesReducer(s0, { type: "add_work_type", rowKey: key, workType: wt });
    expect(s1.form[0]!.workTypes).toHaveLength(2);
    const s2 = rulesReducer(s1, { type: "set_work_type_field", rowKey: key, wtKey: wt.key, field: "ticket", value: "X-1" });
    expect(s2.form[0]!.workTypes[1]).toMatchObject({ workType: "", ticket: "X-1" });
    expect(rulesReducer(s2, { type: "remove_work_type", rowKey: key, wtKey: wt.key }).form[0]!.workTypes).toHaveLength(1);
    let full = initialEditorState(null);
    for (let i = 0; i < MAX_ROWS + 2; i++) full = rulesReducer(full, { type: "add_row", row: emptyRow() });
    expect(full.form).toHaveLength(MAX_ROWS);
  });

  it("trạng thái trang", () => {
    expect(pageStateOf(false, false)).toBe("loading");
    expect(pageStateOf(false, true)).toBe("load_error");
    expect(pageStateOf(true, true)).toBe("ready");
  });
});

describe("093 AC-14 \"Lưu lúc\" theo UTC+7 cố định", () => {
  it("giống nhau với mọi múi giờ của tiến trình (trình duyệt)", () => {
    for (const tz of ["UTC", "Asia/Ho_Chi_Minh", "America/Los_Angeles"]) {
      process.env.TZ = tz;
      expect(vnTimeLabel("2026-12-11T03:00:00.000Z"), tz).toBe("10:00 11/12/2026");
      expect(vnTimeLabel("2026-12-11T04:30:00.000Z"), tz).toBe("11:30 11/12/2026");
      expect(vnTimeLabel("2026-12-31T17:05:00.000Z"), tz).toBe("00:05 01/01/2027");
      expect(headerText(baseOf(V1)), tz).toBe("Phiên bản 1 · Lưu lúc 10:00 11/12/2026 (giờ VN)");
      expect(conflictBody({ version: 2, savedAt: "2026-12-11T03:00:00.000Z" }), tz).toBe(
        "Bản trên app là phiên bản 2, lưu lúc 10:00 11/12/2026 (giờ VN). Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.",
      );
    }
  });
  it("chưa có bộ; ISO hỏng; xung đột current null", () => {
    expect(headerText(baseOf(null))).toBe("Chưa lưu lần nào");
    expect(vnTimeLabel("x")).toBe("x");
    expect(conflictBody(null)).toBe("Bộ rule trên app hiện chưa có phiên bản nào. Thay đổi ở trang này chưa được lưu. Tải bản mới nhất sẽ bỏ các thay đổi đó.");
  });
});

describe("093 D-6 phản hồi API", () => {
  it("GET: null, bộ hợp lệ, sai dạng → undefined", () => {
    expect(parseRulesResponse({ ruleSet: null })).toEqual({ ruleSet: null });
    expect(parseRulesResponse({ ruleSet: V1 })).toEqual({ ruleSet: V1 });
    expect(parseRulesResponse({})).toBeUndefined();
    expect(parseRulesResponse({ ruleSet: { ...V1, version: 0 } })).toBeUndefined();
    expect(parseRulesResponse({ ruleSet: { ...V1, rows: [{ ...V1.rows[0]!, kind: "C" }] } })).toBeUndefined();
  });
  it("PUT: 200, 400 invalid_rule_set, 409, còn lại app_error", () => {
    expect(saveRulesOutcomeOf({ status: 200, json: { changed: false, ruleSet: V1 } })).toEqual({ kind: "saved", changed: false, ruleSet: V1 });
    expect(saveRulesOutcomeOf({ status: 400, json: { error: "invalid_rule_set", issues: [{ path: "rows", code: "too_many" }] } })).toEqual({
      kind: "invalid",
      issues: [{ path: "rows", code: "too_many" }],
    });
    expect(saveRulesOutcomeOf({ status: 409, json: { error: "version_conflict", current: { version: 2, savedAt: V2.savedAt } } })).toEqual({
      kind: "conflict",
      current: { version: 2, savedAt: V2.savedAt },
    });
    expect(saveRulesOutcomeOf({ status: 409, json: { error: "version_conflict", current: null } })).toEqual({ kind: "conflict", current: null });
    expect(saveRulesOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toEqual({ kind: "app_error" });
    expect(saveRulesOutcomeOf({ status: 500, json: null })).toEqual({ kind: "app_error" });
    expect(saveRulesOutcomeOf({ status: 200, json: { changed: true } })).toEqual({ kind: "app_error" });
    expect(saveRulesOutcomeOf(null)).toEqual({ kind: "app_error" });
  });
});
