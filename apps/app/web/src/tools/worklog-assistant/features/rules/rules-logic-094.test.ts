import { describe, expect, it } from "vitest";
import { saveRulesOutcomeOf, type RuleSetDetailDto, type RuleSetDto } from "./api.ts";
import {
  editorStateOf,
  errorsFor,
  fieldErrorsOf,
  INSTRUCTION_FIELD,
  initialEditorState,
  isDirty,
  NO_SET_SOURCE,
  payloadOf,
  rulesReducer,
  savedVisible,
  sourceOfDetail,
  type RulesEditorState,
} from "./rules-logic.ts";

/** 094 AC-12: instruction trong reducer/payload, bộ đang xem, bộ đã bị xoá khi lưu. */

const V1: RuleSetDto = {
  id: 7,
  version: 1,
  savedAt: "2026-12-11T03:00:00.000Z",
  rows: [
    {
      project: "Ops",
      kind: "A",
      defaultLogTicket: null,
      workTypeTickets: [],
      signals: { jiraPrefixes: [], repos: [], keywords: [] },
      referencePatterns: ["OPS-{số}"],
    },
  ],
};
const INSTR_INPUT = "  Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút  \n";
const INSTR_V = "Comment: [{ticket}] mô tả ngắn\n\nHọp: log vào ticket họp, làm tròn 15 phút";

const detail = (p: Partial<RuleSetDetailDto>): RuleSetDetailDto => ({
  id: 7,
  name: "Bộ rule 1",
  active: true,
  version: 1,
  savedAt: V1.savedAt,
  rows: V1.rows,
  instruction: INSTR_V,
  ...p,
});

const typeInstruction = (s: RulesEditorState, value: string) => rulesReducer(s, { type: "set_instruction", value });

describe("094 AC-12 nguồn form", () => {
  it("chi tiết bộ → nguồn: có phiên bản; chưa có phiên bản → ruleSet null (Chưa lưu lần nào) nhưng vẫn biết bộ đang xem", () => {
    expect(sourceOfDetail(detail({}))).toEqual({ setId: 7, ruleSet: V1, instruction: INSTR_V });
    expect(sourceOfDetail(detail({ version: null, savedAt: null, rows: [], instruction: "" }))).toEqual({ setId: 7, ruleSet: null, instruction: "" });
    const s = editorStateOf(sourceOfDetail(detail({})));
    expect(s.setId).toBe(7);
    expect(s.instruction).toBe(INSTR_V);
    expect(s.base.instruction).toBe(INSTR_V);
    expect(isDirty(s)).toBe(false);
    expect(editorStateOf(NO_SET_SOURCE).setId).toBeNull();
  });
});

describe("094 AC-12 instruction tính vào thay đổi chưa lưu, Huỷ thay đổi, Tải bản mới nhất", () => {
  it("sửa instruction → có thay đổi; gõ lại như cũ → sạch; Huỷ thay đổi về instruction gốc", () => {
    const s0 = editorStateOf(sourceOfDetail(detail({})));
    const s1 = typeInstruction(s0, "khác");
    expect(isDirty(s1)).toBe(true);
    expect(isDirty(typeInstruction(s1, INSTR_V))).toBe(false);
    const s2 = rulesReducer(s1, { type: "discard" });
    expect(s2.instruction).toBe(INSTR_V);
    expect(isDirty(s2)).toBe(false);
  });

  it("tải bản mới nhất: form + instruction + bộ đang xem theo bản server; tải lại nền không đổi gì", () => {
    const dirty = typeInstruction(editorStateOf(sourceOfDetail(detail({}))), "khác");
    expect(rulesReducer(dirty, { type: "background", ruleSet: { ...V1, version: 2 } })).toBe(dirty);
    const s = rulesReducer(dirty, { type: "reloaded", ruleSet: { ...V1, version: 2 }, instruction: "mới", setId: 7 });
    expect(s.instruction).toBe("mới");
    expect(s.base.version).toBe(2);
    expect(isDirty(s)).toBe(false);
    // Chưa có bộ, tải bản mới nhất ra bộ vừa được tạo ở nơi khác: bộ đang xem đổi theo.
    const fromNone = rulesReducer(editorStateOf(NO_SET_SOURCE), { type: "reloaded", ruleSet: V1, instruction: "", setId: 7 });
    expect(fromNone.setId).toBe(7);
  });
});

describe("094 AC-12 lưu", () => {
  it("payload: ruleSetId khi đang xem một bộ, không có khoá khi chưa có bộ; instruction nguyên văn", () => {
    const s = typeInstruction(editorStateOf(sourceOfDetail(detail({}))), INSTR_INPUT);
    const body = payloadOf(s.base.version, s.form, { ruleSetId: s.setId, instruction: s.instruction });
    expect(body).toEqual({ ruleSetId: 7, baseVersion: 1, rows: V1.rows, instruction: INSTR_INPUT });
    const none = payloadOf(null, [], { ruleSetId: null, instruction: "" });
    expect("ruleSetId" in none).toBe(false);
    expect(none).toEqual({ baseVersion: null, rows: [], instruction: "" });
    // Thân 093 (không extra): không có ruleSetId, không có instruction.
    expect(Object.keys(payloadOf(1, []))).toEqual(["baseVersion", "rows"]);
  });

  it("200: base = rows của response + normalizeInstruction(instruction đã gửi); bộ đang xem = id của response (bộ tạo ngầm)", () => {
    const s0 = typeInstruction(editorStateOf(NO_SET_SOURCE), INSTR_INPUT);
    const s1 = rulesReducer(s0, { type: "save_result", sent: s0.form, sentInstruction: INSTR_INPUT, outcome: { kind: "saved", changed: true, ruleSet: V1 } });
    expect(s1.setId).toBe(7);
    expect(s1.instruction).toBe(INSTR_V);
    expect(s1.base.instruction).toBe(INSTR_V);
    expect(isDirty(s1)).toBe(false);
    expect(savedVisible(s1)).toBe(true);
    // Không gửi instruction (093): giữ instruction gốc.
    const s2 = rulesReducer(initialEditorState(V1), { type: "save_result", sent: [], outcome: { kind: "saved", changed: false, ruleSet: V1 } });
    expect(s2.instruction).toBe("");
  });

  it("400: path instruction → ô instruction (đứng trước lỗi rows); sửa ô instruction mất lỗi của ô đó", () => {
    const s0 = typeInstruction(editorStateOf(sourceOfDetail(detail({}))), "x".repeat(4001));
    const issues = [
      { path: "instruction", code: "too_long" },
      { path: "rows.0.project", code: "required" },
    ];
    const errors = fieldErrorsOf(issues, s0.form);
    expect(errors[0]).toMatchObject({ path: "instruction", field: INSTRUCTION_FIELD, text: "Dài quá 4000 ký tự." });
    expect(fieldErrorsOf([{ path: "instruction", code: "invalid_text" }], [])[0]!.text).toBe("Có ký tự điều khiển không hợp lệ: xoá rồi gõ lại.");
    expect(fieldErrorsOf([{ path: "instruction", code: "lạ" }], [])[0]!.text).toBe("Giá trị không hợp lệ.");
    const s1 = rulesReducer(s0, { type: "save_result", sent: s0.form, sentInstruction: s0.instruction, outcome: { kind: "invalid", issues } });
    expect(errorsFor(s1.errors, INSTRUCTION_FIELD)).toHaveLength(1);
    expect(isDirty(s1)).toBe(true);
    const s2 = typeInstruction(s1, "ngắn");
    expect(errorsFor(s2.errors, INSTRUCTION_FIELD)).toHaveLength(0);
    expect(s2.errors).toHaveLength(1);
  });

  it("404 rule_set_not_found: gone, form giữ nguyên (vẫn có thay đổi), Huỷ thay đổi vẫn được; tải lại 404 cũng gone", () => {
    expect(saveRulesOutcomeOf({ status: 404, json: { error: "rule_set_not_found" } })).toEqual({ kind: "set_gone" });
    expect(saveRulesOutcomeOf({ status: 404, json: { error: "not_found" } })).toEqual({ kind: "app_error" });
    const s0 = typeInstruction(editorStateOf(sourceOfDetail(detail({}))), "khác");
    const s1 = rulesReducer(s0, { type: "save_result", sent: s0.form, sentInstruction: "khác", outcome: { kind: "set_gone" } });
    expect(s1.gone).toBe(true);
    expect(s1.instruction).toBe("khác");
    expect(isDirty(s1)).toBe(true);
    expect(rulesReducer(s1, { type: "discard" }).gone).toBe(true);
    const conflicted = rulesReducer(s0, { type: "save_result", sent: s0.form, outcome: { kind: "conflict", current: null } });
    const s2 = rulesReducer(conflicted, { type: "reload_gone" });
    expect(s2.gone).toBe(true);
    expect(s2.conflict).toBeNull();
  });
});
