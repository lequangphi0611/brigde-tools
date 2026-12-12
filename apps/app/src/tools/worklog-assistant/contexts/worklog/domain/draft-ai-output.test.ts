import { describe, expect, it } from "vitest";
import { DRAFT_AI_OUTPUT_SCHEMA, FIXED_AI_REPLIES, cleanAiMessage, displayTextOf, parseDraftAiOutput } from "./draft-ai-output.ts";

type Schema = { type?: unknown; required?: readonly string[]; additionalProperties?: boolean; properties?: Record<string, Schema>; items?: Schema };

describe("DRAFT_AI_OUTPUT_SCHEMA (095 AC-12)", () => {
  it("mọi object: mọi khoá bắt buộc, additionalProperties false", () => {
    const objects: Schema[] = [];
    const walk = (s: Schema | undefined) => {
      if (s === undefined) return;
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (types.includes("object")) objects.push(s);
      for (const p of Object.values(s.properties ?? {})) walk(p);
      walk(s.items);
    };
    walk(DRAFT_AI_OUTPUT_SCHEMA as unknown as Schema);
    expect(objects).toHaveLength(3);
    for (const o of objects) {
      expect(o.additionalProperties).toBe(false);
      expect([...(o.required ?? [])].sort()).toEqual(Object.keys(o.properties ?? {}).sort());
    }
  });
});

const entry = { date: "2026-12-11", logTicket: "SM-1", workRef: null, durationMinutes: 90, description: "Sửa form" };

describe("parseDraftAiOutput (095 AC-12)", () => {
  it("operations hợp lệ: add / update / delete", () => {
    const r = parseDraftAiOutput({
      kind: "operations",
      message: "Mình đã thêm.",
      operations: [
        { op: "add", entryId: null, entry },
        { op: "update", entryId: 2, entry },
        { op: "delete", entryId: 1, entry: null },
      ],
    });
    expect(r).toEqual({
      ok: true,
      output: {
        kind: "operations",
        message: "Mình đã thêm.",
        operations: [{ op: "add", entry }, { op: "update", entryId: 2, entry }, { op: "delete", entryId: 1 }],
      },
    });
  });

  it("sai hình dạng → bad_output", () => {
    const bad: unknown[] = [
      null,
      "x",
      [],
      { kind: "operations" },
      { kind: "operations", message: "m" },
      { kind: "nope", message: "m", operations: [] },
      { kind: "clarify", message: 1, operations: [] },
      { kind: "operations", message: "m", operations: [{ op: "add", entryId: null }] },
      { kind: "operations", message: "m", operations: [{ op: "add", entryId: null, entry: { ...entry, date: 1 } }] },
      { kind: "operations", message: "m", operations: [{ op: "add", entryId: null, entry: { ...entry, durationMinutes: "90" } }] },
      { kind: "operations", message: "m", operations: [{ op: "add", entryId: 3, entry }] },
      { kind: "operations", message: "m", operations: [{ op: "update", entryId: null, entry }] },
      { kind: "operations", message: "m", operations: [{ op: "update", entryId: 1.5, entry }] },
      { kind: "operations", message: "m", operations: [{ op: "delete", entryId: "1", entry: null }] },
      { kind: "operations", message: "m", operations: [{ op: "merge", entryId: 1, entry }] },
    ];
    for (const b of bad) expect(parseDraftAiOutput(b), JSON.stringify(b)).toEqual({ ok: false, error: "bad_output" });
  });

  it("kind khác operations bỏ qua operations; operations rỗng → clarify", () => {
    expect(parseDraftAiOutput({ kind: "off_topic", message: "x", operations: [{ op: "add", entryId: null, entry }] })).toEqual({ ok: true, output: { kind: "off_topic", message: "x", operations: [] } });
    expect(parseDraftAiOutput({ kind: "question", message: "y", operations: "rác" })).toEqual({ ok: true, output: { kind: "question", message: "y", operations: [] } });
    expect(parseDraftAiOutput({ kind: "operations", message: "Mấy giờ?", operations: [] })).toEqual({ ok: true, output: { kind: "clarify", message: "Mấy giờ?", operations: [] } });
  });

  it("message > 1000 cắt + '…' (tổng 1000), ký tự điều khiển bị bỏ (giữ \\n)", () => {
    const long = parseDraftAiOutput({ kind: "clarify", message: "a".repeat(1500), operations: [] });
    expect(long.ok && long.output.message).toBe(`${"a".repeat(999)}…`);
    expect(cleanAiMessage("a".repeat(1000))).toBe("a".repeat(1000));
    expect(cleanAiMessage(" a\u0000b\u0007\r\nc\u001b ")).toBe("ab\nc");
  });
});

describe("displayTextOf", () => {
  it("operations/clarify dùng lời AI; ba kind kia dùng câu cố định của code", () => {
    expect(displayTextOf({ kind: "operations", message: "Đã thêm", operations: [] })).toBe("Đã thêm");
    expect(displayTextOf({ kind: "clarify", message: "Mấy giờ?", operations: [] })).toBe("Mấy giờ?");
    expect(displayTextOf({ kind: "off_topic", message: "x", operations: [] })).toBe(FIXED_AI_REPLIES.off_topic);
    expect(displayTextOf({ kind: "question", message: "y", operations: [] })).toBe("Hỏi đáp về worklog chưa có ở bản này. Bạn xem trang Worklog theo ngày hoặc Lịch.");
    expect(displayTextOf({ kind: "log_request", message: "z", operations: [] })).toBe("Bước kiểm và log lên Jira chưa có ở bản này: nháp vẫn được giữ.");
    expect(displayTextOf({ kind: "clarify", message: "", operations: [] })).not.toBe("");
  });
});
