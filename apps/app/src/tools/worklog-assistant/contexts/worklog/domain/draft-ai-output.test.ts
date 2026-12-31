import { describe, expect, it } from "vitest";
import { DRAFT_AI_OUTPUT_SCHEMA, FIXED_AI_REPLIES, cleanAiMessage, displayTextOf, parseDraftAiOutput } from "./draft-ai-output.ts";

type Schema = { type?: unknown; required?: readonly string[]; additionalProperties?: boolean; properties?: Record<string, Schema>; items?: Schema };

describe("DRAFT_AI_OUTPUT_SCHEMA (095 AC-12, 101 AC-8)", () => {
  it("khoá bắt buộc question: object | null, type đủ 5 giá trị, from/to/ticket/project string | null", () => {
    const s = DRAFT_AI_OUTPUT_SCHEMA as unknown as Schema & { properties: Record<string, Schema & { properties: Record<string, { type: unknown; enum?: unknown }> }> };
    expect(s.required).toContain("question");
    const q = s.properties.question;
    expect(q?.type).toEqual(["object", "null"]);
    expect(q?.additionalProperties).toBe(false);
    expect(q?.properties.type).toEqual({ type: "string", enum: ["worklogs", "short_days", "rule", "other_person", "unsupported"] });
    for (const k of ["from", "to", "ticket", "project"]) expect(q?.properties[k]).toEqual({ type: ["string", "null"] });
  });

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
    expect(objects).toHaveLength(4);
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
        question: null,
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
    expect(parseDraftAiOutput({ kind: "off_topic", message: "x", operations: [{ op: "add", entryId: null, entry }] })).toEqual({ ok: true, output: { kind: "off_topic", message: "x", operations: [], question: null } });
    expect(parseDraftAiOutput({ kind: "operations", message: "Mấy giờ?", operations: [] })).toEqual({ ok: true, output: { kind: "clarify", message: "Mấy giờ?", operations: [], question: null } });
  });

  it("101: kind question + question hợp lệ → tham số đã trim (rỗng/quá 100 → null)", () => {
    const r = parseDraftAiOutput({ kind: "question", message: "Bạn đã log 99h", operations: [], question: { type: "worklogs", from: "2026-12-07 ", to: "2026-12-13", ticket: " sm-7 ", project: "" } });
    expect(r).toEqual({ ok: true, output: { kind: "question", message: "Bạn đã log 99h", operations: [], question: { type: "worklogs", from: "2026-12-07", to: "2026-12-13", ticket: "sm-7", project: null } } });
    const long = parseDraftAiOutput({ kind: "question", message: "", operations: [], question: { type: "rule", from: null, to: null, ticket: null, project: "a".repeat(101) } });
    expect(long.ok && long.output.question?.project).toBeNull();
  });

  it("101: kind question + question vắng, null, sai hình dạng, type lạ → unsupported, không bad_output; operations bị bỏ qua", () => {
    const unsupported = { type: "unsupported", from: null, to: null, ticket: null, project: null };
    for (const question of [undefined, null, "x", { type: "boss" }, { type: "lương", from: null, to: null, ticket: null, project: null }, { type: "worklogs", from: 5, to: null, ticket: null, project: null }]) {
      const r = parseDraftAiOutput({ kind: "question", message: "y", operations: "rác", ...(question === undefined ? {} : { question }) });
      expect(r, JSON.stringify(question)).toEqual({ ok: true, output: { kind: "question", message: "y", operations: [], question: unsupported } });
    }
  });

  it("101: kind khác question bỏ qua question kể cả khi vắng hay sai (đầu ra kiểu 095 vẫn hợp lệ)", () => {
    expect(parseDraftAiOutput({ kind: "clarify", message: "Mấy giờ?", operations: [], question: { type: "worklogs", from: null, to: null, ticket: null, project: null } })).toEqual({
      ok: true,
      output: { kind: "clarify", message: "Mấy giờ?", operations: [], question: null },
    });
    expect(parseDraftAiOutput({ kind: "off_topic", message: "x", operations: [], question: "rác" })).toEqual({ ok: true, output: { kind: "off_topic", message: "x", operations: [], question: null } });
  });

  it("202: entry.dateQuote là chữ hoặc null thì giữ; vắng hay sai kiểu thì bỏ khoá, không bad_output; schema bắt buộc khoá này", () => {
    const entry = { date: "2026-12-11", logTicket: null, workRef: null, durationMinutes: null, description: "x" };
    const parse = (extra: object) => parseDraftAiOutput({ kind: "operations", message: "m", operations: [{ op: "add", entryId: null, entry: { ...entry, ...extra } }] });
    for (const dateQuote of ["hôm qua", null]) expect(parse({ dateQuote })).toMatchObject({ ok: true, output: { operations: [{ entry: { dateQuote } }] } });
    for (const extra of [{}, { dateQuote: 5 }]) {
      const r = parse(extra);
      expect(r.ok && r.output.operations).toEqual([{ op: "add", entry }]);
    }
    expect(DRAFT_AI_OUTPUT_SCHEMA.properties.operations.items.properties.entry.required).toContain("dateQuote");
  });

  it("message > 1000 cắt + '…' (tổng 1000), ký tự điều khiển bị bỏ (giữ \\n)", () => {
    const long = parseDraftAiOutput({ kind: "clarify", message: "a".repeat(1500), operations: [] });
    expect(long.ok && long.output.message).toBe(`${"a".repeat(999)}…`);
    expect(cleanAiMessage("a".repeat(1000))).toBe("a".repeat(1000));
    expect(cleanAiMessage(" a\u0000b\u0007\r\nc\u001b ")).toBe("ab\nc");
  });
});

describe("displayTextOf", () => {
  it("operations/clarify dùng lời AI; off_topic/log_request dùng câu cố định của code; question không còn câu cố định (101)", () => {
    expect(Object.keys(FIXED_AI_REPLIES).sort()).toEqual(["log_request", "off_topic"]);
    expect(displayTextOf({ kind: "operations", message: "Đã thêm" })).toBe("Đã thêm");
    expect(displayTextOf({ kind: "clarify", message: "Mấy giờ?" })).toBe("Mấy giờ?");
    expect(displayTextOf({ kind: "off_topic", message: "x" })).toBe(FIXED_AI_REPLIES.off_topic);
    expect(displayTextOf({ kind: "log_request", message: "z" })).toBe("Mình mở hộp xác nhận để bạn kiểm rồi log lên Jira.");
    expect(displayTextOf({ kind: "clarify", message: "" })).not.toBe("");
  });
});
