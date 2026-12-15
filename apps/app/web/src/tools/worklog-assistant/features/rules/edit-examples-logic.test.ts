import { describe, expect, it } from "vitest";
import { deleteExampleOutcomeOf, parseEditExamplesResponse, type EditExampleDto, type EditExamplesDto } from "./api.ts";
import { changedLineOf, EditExamplesGone, exampleCellText, examplesBlockStateOf, focusAfterDelete, withoutExample, worklogDayText } from "./edit-examples-logic.ts";

const EX: EditExampleDto = {
  id: 2,
  createdAt: "2026-12-11T02:30:00.000Z",
  createdTime: "09:30 11/12/2026",
  date: "2026-12-11",
  message: "chiều họp sprint 1 tiếng",
  aiDraft: { logTicket: "SM-1", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  logged: { logTicket: "SM-2", workRef: null, durationMinutes: 60, description: "Họp sprint" },
  changed: ["logTicket"],
  usable: true,
};
const DATA: EditExamplesDto = { max: 50, perPrompt: 10, examples: [EX, { ...EX, id: 1 }] };

describe("099 parseEditExamplesResponse", () => {
  it("đúng dạng → DTO; sai dạng → undefined", () => {
    expect(parseEditExamplesResponse(JSON.parse(JSON.stringify(DATA)))).toEqual(DATA);
    expect(parseEditExamplesResponse({ max: 50, perPrompt: 10, examples: [] })).toEqual({ max: 50, perPrompt: 10, examples: [] });
    for (const bad of [
      null,
      [],
      { max: 50, perPrompt: 10 },
      { max: 0, perPrompt: 10, examples: [] },
      { ...DATA, examples: [{ ...EX, changed: ["ticket"] }] },
      { ...DATA, examples: [{ ...EX, date: "11/12/2026" }] },
      { ...DATA, examples: [{ ...EX, usable: "true" }] },
      { ...DATA, examples: [{ ...EX, aiDraft: { ...EX.aiDraft, durationMinutes: "60" } }] },
      { ...DATA, examples: [{ ...EX, logged: null }] },
    ]) {
      expect(parseEditExamplesResponse(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });
});

describe("099 deleteExampleOutcomeOf", () => {
  it("200 deleted; 404 not_found → gone; còn lại → error", () => {
    expect(deleteExampleOutcomeOf({ status: 200, json: { deleted: true } })).toBe("deleted");
    expect(deleteExampleOutcomeOf({ status: 404, json: { error: "not_found" } })).toBe("gone");
    expect(deleteExampleOutcomeOf({ status: 200, json: {} })).toBe("error");
    expect(deleteExampleOutcomeOf({ status: 400, json: { error: "invalid_input" } })).toBe("error");
    expect(deleteExampleOutcomeOf({ status: 500, json: null })).toBe("error");
    expect(deleteExampleOutcomeOf(null)).toBe("error");
  });
});

describe("099 examplesBlockStateOf", () => {
  it("có dữ liệu: ready (full khi >= max) hoặc empty, kể cả khi lần tải lại lỗi; chưa có: loading / hidden (404) / error", () => {
    expect(examplesBlockStateOf({ data: DATA, isError: false, error: null })).toEqual({ kind: "ready", examples: DATA.examples, max: 50, full: false });
    expect(examplesBlockStateOf({ data: { ...DATA, max: 2 }, isError: true, error: new Error("x") })).toMatchObject({ kind: "ready", full: true });
    expect(examplesBlockStateOf({ data: { ...DATA, examples: [] }, isError: false, error: null })).toEqual({ kind: "empty" });
    expect(examplesBlockStateOf({ data: undefined, isError: false, error: null })).toEqual({ kind: "loading" });
    expect(examplesBlockStateOf({ data: undefined, isError: true, error: new EditExamplesGone() })).toEqual({ kind: "hidden" });
    expect(examplesBlockStateOf({ data: undefined, isError: true, error: new Error("x") })).toEqual({ kind: "error" });
  });
});

describe("099 ô, dòng Đã sửa, ngày", () => {
  it("exampleCellText: null/rỗng → null; Giờ theo durationText", () => {
    expect(exampleCellText("logTicket", EX.aiDraft)).toBe("SM-1");
    expect(exampleCellText("workRef", EX.aiDraft)).toBeNull();
    expect(exampleCellText("description", { ...EX.aiDraft, description: "" })).toBeNull();
    expect(exampleCellText("durationMinutes", { ...EX.aiDraft, durationMinutes: 120 })).toBe("2h");
    expect(exampleCellText("durationMinutes", { ...EX.aiDraft, durationMinutes: 90 })).toBe("1h 30m");
    expect(exampleCellText("durationMinutes", { ...EX.aiDraft, durationMinutes: 30 })).toBe("30m");
    expect(exampleCellText("durationMinutes", { ...EX.aiDraft, durationMinutes: null })).toBeNull();
  });

  it("changedLineOf: nhãn cột theo thứ tự cột; rỗng → null", () => {
    expect(changedLineOf(["description", "workRef"])).toBe("Đã sửa: Tham chiếu, Description");
    expect(changedLineOf(["logTicket"])).toBe("Đã sửa: Ticket log");
    expect(changedLineOf(["durationMinutes", "logTicket", "description", "workRef"])).toBe("Đã sửa: Ticket log, Tham chiếu, Giờ, Description");
    expect(changedLineOf([])).toBeNull();
  });

  it("worklogDayText: YYYY-MM-DD → DD/MM/YYYY", () => {
    expect(worklogDayText("2026-12-09")).toBe("09/12/2026");
  });
});

describe("099 focusAfterDelete, withoutExample", () => {
  it("thẻ kế tiếp → thẻ trên → h2", () => {
    expect(focusAfterDelete([5, 4, 3], 5)).toEqual({ kind: "delete", id: 4 });
    expect(focusAfterDelete([5, 4, 3], 4)).toEqual({ kind: "delete", id: 3 });
    expect(focusAfterDelete([5, 4, 3], 3)).toEqual({ kind: "delete", id: 4 });
    expect(focusAfterDelete([5], 5)).toEqual({ kind: "heading" });
    expect(focusAfterDelete([], 5)).toEqual({ kind: "heading" });
  });

  it("bỏ qua thẻ đang chờ xoá: dưới → trên → h2", () => {
    expect(focusAfterDelete([5, 4, 3, 2], 4, new Set([3]))).toEqual({ kind: "delete", id: 2 });
    expect(focusAfterDelete([5, 4, 3], 4, new Set([3]))).toEqual({ kind: "delete", id: 5 });
    expect(focusAfterDelete([5, 4, 3], 4, new Set([3, 5]))).toEqual({ kind: "heading" });
    expect(focusAfterDelete([5, 4, 3], 9, new Set([5]))).toEqual({ kind: "delete", id: 4 });
  });

  it("withoutExample bỏ đúng ví dụ, giữ max/perPrompt", () => {
    expect(withoutExample(DATA, 2)).toEqual({ max: 50, perPrompt: 10, examples: [{ ...EX, id: 1 }] });
    expect(withoutExample(undefined, 2)).toBeUndefined();
  });
});
