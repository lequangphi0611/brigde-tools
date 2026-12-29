import { describe, expect, it } from "vitest";
import { WorklogAiScript } from "./worklog-ai-script.ts";

describe("202 WorklogAiScript: entry.dateQuote của bước kịch bản", () => {
  const CONTENT = JSON.stringify({ message: "«Sửa» form 1h30" });
  const next = (output: unknown, content = CONTENT) => {
    const ai = new WorklogAiScript();
    ai.set([{ output }]);
    return ai.next(null, content);
  };
  const step = (entry: unknown) => ({ kind: "operations", message: "m", operations: [{ op: "add", entryId: null, entry }] });

  it("không khai → chữ đầu tiên của tin đang gửi; khai rõ (kể cả null) → giữ nguyên; delete, đầu ra khác, lỗi → không đụng", () => {
    expect(next(step({ date: "2026-12-11" }))).toEqual({ output: step({ date: "2026-12-11", dateQuote: "Sửa" }) });
    for (const same of [step({ date: "x", dateQuote: null }), step({ date: "x", dateQuote: "hôm qua" }), step(null), { findings: [] }, "x"]) expect(next(same)).toEqual({ output: same });
    const ai = new WorklogAiScript();
    ai.set([{ fail: "timeout" }]);
    expect([ai.next(null, CONTENT), ai.next(null, CONTENT)]).toEqual([{ fail: "timeout" }, null]);
  });

  it("content không phải JSON hoặc không có tin → dateQuote null", () => {
    for (const content of ["x", "{}"]) expect(next(step({ date: "x" }), content)).toEqual({ output: step({ date: "x", dateQuote: null }) });
  });
});
