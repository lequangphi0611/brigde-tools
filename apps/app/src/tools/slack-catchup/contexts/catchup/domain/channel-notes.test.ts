import { describe, expect, it } from "vitest";
import { CHANNEL_NOTES_SCHEMA, MAX_CODES_PER_POINT, MAX_POINT_TEXT, MAX_POINTS_PER_CALL, NOTE_GROUPS, parseChunkOutput, type ChunkCheck } from "./channel-notes.ts";
import type { ChunkMessage, SummaryChunk } from "./summary-chunks.ts";

const cm = (code: string, threadCode: string | null): ChunkMessage => ({ code, ts: "1800000000.000100", userId: "U01", text: "x", beforePeriod: false, threadCode, repeated: false });
// m1 lẻ; thread m2 (m2, m3); thread m4 (m4, m5)
const chunk: SummaryChunk = { messages: [cm("m1", null), cm("m2", "m2"), cm("m3", "m2"), cm("m4", "m4"), cm("m5", "m4")], threadCodes: ["m2", "m4"] };
const ok = (output: unknown, threads?: readonly string[]): ChunkCheck => {
  const r = parseChunkOutput(output, chunk, threads);
  if (!r.ok) throw new Error("bad_output");
  return r.check;
};

describe("kiểm đầu ra tóm channel (171 AC-4, AC-5)", () => {
  it("schema cố định: mọi khoá bắt buộc, không khoá thừa, 5 nhóm của memo", () => {
    expect(CHANNEL_NOTES_SCHEMA.required).toEqual(["points", "threads"]);
    expect(CHANNEL_NOTES_SCHEMA.additionalProperties).toBe(false);
    expect(CHANNEL_NOTES_SCHEMA.properties.points.items.required).toEqual(["group", "text", "messageCodes"]);
    expect([...NOTE_GROUPS]).toEqual(["waiting_on_me", "decided", "deadline_scope_change", "open_issue", "fyi"]);
  });

  it("đầu ra hợp lệ: giữ ý, phán quyết từng thread", () => {
    const c = ok({
      points: [{ group: "waiting_on_me", text: "  Tuấn nhờ review PR trước thứ Sáu ", messageCodes: ["m3", "m2"] }],
      threads: [
        { threadCode: "m2", verdict: "has_points" },
        { threadCode: "m4", verdict: "nothing" },
      ],
    });
    expect(c.points).toEqual([{ group: "waiting_on_me", text: "Tuấn nhờ review PR trước thứ Sáu", messageCodes: ["m3", "m2"] }]);
    expect([...c.verdicts]).toEqual([["m2", "has_points"], ["m4", "nothing"]]);
    expect(c.missingThreads).toEqual([]);
    expect([c.invalidCodes, c.droppedPoints, c.unknownThreads]).toEqual([0, 0, 0]);
  });

  it("mã tin không có trong phần bị bỏ và đếm; ý không còn mã hợp lệ bị bỏ; mã trùng bỏ", () => {
    const c = ok({
      points: [
        { group: "fyi", text: "a", messageCodes: ["m1", "m99", "m1", 7] },
        { group: "fyi", text: "b", messageCodes: ["m98"] },
        { group: "fyi", text: "c", messageCodes: [] },
      ],
      threads: [],
    });
    expect(c.points.map((p) => [p.text, p.messageCodes])).toEqual([["a", ["m1"]]]);
    expect(c.invalidCodes).toBe(3);
    expect(c.droppedPoints).toBe(2);
  });

  it("ý sai nhóm, chữ rỗng hay sai dạng bị bỏ và đếm; chữ dài bị cắt; tối đa MAX_CODES_PER_POINT mã", () => {
    const many: string[] = Array.from({ length: MAX_CODES_PER_POINT + 3 }, (_, i): string => (i % 2 === 0 ? "m1" : "m3")).concat(["m2", "m4", "m5"]);
    const c = ok({
      points: [
        { group: "urgent", text: "x", messageCodes: ["m1"] },
        { group: "fyi", text: "   ", messageCodes: ["m1"] },
        "chuỗi",
        { group: "fyi", text: "d".repeat(MAX_POINT_TEXT + 10), messageCodes: many },
      ],
      threads: [],
    });
    expect(c.droppedPoints).toBe(3);
    expect([...(c.points[0]?.text ?? "")].length).toBe(MAX_POINT_TEXT);
    expect(c.points[0]?.text.endsWith("…")).toBe(true);
    expect(c.points[0]?.messageCodes).toEqual(["m1", "m3", "m2", "m4", "m5"]);
  });

  it("quá MAX_POINTS_PER_CALL ý: phần dư bị bỏ và đếm", () => {
    const points = Array.from({ length: MAX_POINTS_PER_CALL + 2 }, () => ({ group: "fyi", text: "y", messageCodes: ["m1"] }));
    const c = ok({ points, threads: [] });
    expect(c.points).toHaveLength(MAX_POINTS_PER_CALL);
    expect(c.droppedPoints).toBe(2);
  });

  it("thread thiếu phán quyết được liệt kê; phán quyết cho thread lạ hay sai dạng bị bỏ và đếm", () => {
    const c = ok({ points: [], threads: [{ threadCode: "m1", verdict: "nothing" }, { threadCode: "m9", verdict: "nothing" }, { threadCode: "m2", verdict: "maybe" }, null] });
    expect(c.missingThreads).toEqual(["m2", "m4"]);
    expect(c.unknownThreads).toBe(4);
  });

  it("ý dẫn tới tin của một thread thì thread đó là has_points (kể cả khi AI ghi nothing hoặc không phán quyết)", () => {
    const c = ok({ points: [{ group: "decided", text: "chốt", messageCodes: ["m5"] }], threads: [{ threadCode: "m4", verdict: "nothing" }] });
    expect(c.verdicts.get("m4")).toBe("has_points");
    const d = ok({ points: [{ group: "decided", text: "chốt", messageCodes: ["m3"] }], threads: [] });
    expect([...d.verdicts]).toEqual([["m2", "has_points"]]);
    expect(d.missingThreads).toEqual(["m4"]);
  });

  it("hỏi lại: chỉ thread được hỏi mới tính, phán quyết cho thread khác là thread lạ", () => {
    const c = ok({ points: [], threads: [{ threadCode: "m2", verdict: "nothing" }, { threadCode: "m4", verdict: "nothing" }] }, ["m4"]);
    expect([...c.verdicts]).toEqual([["m4", "nothing"]]);
    expect(c.unknownThreads).toBe(1);
  });

  it.each([[null], ["text"], [[]], [{ points: [] }], [{ threads: [] }], [{ points: {}, threads: [] }]])("sai dạng ở mức gốc %j → bad_output", (output) => {
    expect(parseChunkOutput(output, chunk)).toEqual({ ok: false, error: "bad_output" });
  });
});
