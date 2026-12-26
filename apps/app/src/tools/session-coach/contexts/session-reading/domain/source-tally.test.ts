import { describe, expect, it } from "vitest";
import { metadata, prompt, toolResult, toolUse, typedPrompt } from "./testing/transcript-samples.ts";
import { SourceTally, type TallyReport } from "./source-tally.ts";
import { parseTranscriptLine } from "./transcript-line.ts";

type File = { readonly subagent?: boolean; readonly lines: readonly string[] };
function tally(files: readonly File[], since = 0): TallyReport {
  const t = new SourceTally(since);
  for (const f of files) {
    t.beginFile(f.subagent === true);
    for (const l of f.lines) t.add(parseTranscriptLine(l, f.subagent === true));
  }
  return t.report();
}
const day = (d: string): Record<string, unknown> => ({ timestamp: `${d}T10:00:00.000Z` });

describe("session và khoảng ngày (200 AC-6)", () => {
  it("chỉ file chính có dòng hội thoại là session; ngày theo UTC", () => {
    const r = tally([
      { lines: [prompt("a", day("2026-12-01")), prompt("b", day("2026-12-03"))] },
      { lines: [prompt("c", day("2026-12-03"))] },
      { lines: [metadata("summary")] },
      { lines: [] },
      { subagent: true, lines: [prompt("d", day("2026-12-09"))] },
    ]);
    expect(r).toMatchObject({ sessions: 2, from: "2026-12-01", to: "2026-12-09", activeDays: 3 });
  });

  it("entrypoint: chỉ in giá trị đã biết", () => {
    const f = (entrypoint: unknown): File => ({ lines: [prompt("a", { entrypoint })] });
    expect(tally([f("cli"), f("cli"), f("sdk-cli"), f("cong-ty-x"), f(undefined)]).entrypoints).toEqual([
      { code: "cli", count: 2 },
      { code: "none", count: 1 },
      { code: "other", count: 1 },
      { code: "sdk-cli", count: 1 },
    ]);
  });

  it("dòng cũ hơn mốc không tính vào số nào khác", () => {
    const r = tally([{ lines: [prompt("cũ", day("2026-10-01")), typedPrompt("mới", day("2026-12-01"))] }], Date.parse("2026-11-26T00:00:00Z"));
    expect(r).toMatchObject({ sessions: 1, from: "2026-12-01", activeDays: 1, prompts: { marked: 1, inferred: 0 }, lines: { total: 2, older: 1, messages: 1 } });
  });

  it("nguồn rỗng", () => expect(tally([])).toMatchObject({ sessions: 0, from: null, to: null, activeDays: 0, entrypoints: [], versions: [] }));
});

describe("dòng chép (200 AC-5)", () => {
  it("uuid đã gặp chỉ đếm ở copied; file chỉ có dòng chép không phải session", () => {
    const a = [prompt("a"), toolUse("t1", "Bash", {}), toolResult("t1", "Exit code 1", true)];
    const r = tally([{ lines: a }, { lines: [...a.map((l) => JSON.stringify({ ...(JSON.parse(l) as object), forkedFrom: { sessionId: "s-1" } })), prompt("b")] }, { lines: a }]);
    expect(r).toMatchObject({ sessions: 2, forkedFiles: 1, prompts: { inferred: 2 }, lines: { copied: 6, messages: 4 }, tools: { bash: 1, results: 1, unlinked: 0, shellErrors: 1 } });
  });
});

it("dòng được chép với uuid mới: repeatedIds báo số đếm bị thổi lên (200 AC-5)", () => {
  expect(tally([{ lines: [toolUse("t1", "Bash", {})] }, { lines: [toolUse("t1", "Bash", {})] }])).toMatchObject({ lines: { copied: 0 }, tools: { bash: 2, repeatedIds: 1 } });
});

describe("số của prompt và tool (200 AC-3)", () => {
  it("prompt theo bằng chứng, chữ máy tạo, lệnh, prompt qua SDK", () => {
    const r = tally([
      { lines: [typedPrompt("a"), prompt("b"), prompt("c", { entrypoint: "sdk-cli" }), prompt("x", { isMeta: true }), prompt("<command-name>/clear</command-name>"), metadata("attachment", { attachment: { type: "queued_command", prompt: "d" } })] },
    ]);
    expect(r.prompts).toEqual({ marked: 1, inferred: 2, queued: 1, machine: 1, slashCommands: 1, viaSdk: 1 });
  });

  it("nối kết quả với lời gọi trên cả nguồn, kể cả khi lời gọi ở file đọc sau", () => {
    const r = tally([
      { lines: [toolResult("t1", "Exit code 2\nhỏng", true), toolResult("lạ", "x", true)] },
      { lines: [toolUse("t1", "Bash", {}), toolUse("t2", "PowerShell", {}), toolResult("t2", "từ chối", true), toolUse("t3", "Read", {}), toolResult("t3", "Exit code 1", true)] },
    ]);
    expect(r.tools).toEqual({ bash: 1, powershell: 1, other: 1, results: 4, unlinked: 1, repeatedIds: 0, shellErrors: 2, shellErrorsWithExitCode: 1 });
  });
});

describe("dòng lạ theo phiên bản (200 AC-4)", () => {
  it("dòng không ghi phiên bản tính cho phiên bản gần nhất trước nó trong file; đầu file là none", () => {
    const r = tally([
      { lines: [metadata("la-1"), prompt("a", { version: "2.1.9" }), metadata("la-1"), "{hỏng", JSON.stringify({ type: "user" })] },
      { lines: [prompt("b", { version: "2.1.10" }), metadata("la-2")] },
    ]);
    expect(r.versions).toEqual([
      { version: "2.1.9", lines: 4, unknownType: 1, badShape: 1, badJson: 1 },
      { version: "2.1.10", lines: 2, unknownType: 1, badShape: 0, badJson: 0 },
      { version: "none", lines: 1, unknownType: 1, badShape: 0, badJson: 0 },
    ]);
    expect(r.unknownTypes).toEqual([{ code: "la-1", count: 2 }, { code: "la-2", count: 1 }]);
    expect(r.badShapes).toEqual([{ code: "no_message", count: 1 }]);
    expect(r.lines).toMatchObject({ total: 7, unknownType: 3, badShape: 1, badJson: 1, messages: 2 });
  });

  it("tên type và phiên bản lạ dạng chỉ thành other", () => {
    const r = tally([{ lines: [metadata("C:\\bí mật", { version: "du-an-x" }), metadata("Tên Dự Án"), "{}"] }]);
    expect(r.unknownTypes).toEqual([{ code: "other", count: 3 }]);
    expect(r.versions.map((v) => v.version)).toEqual(["other"]);
  });
});

it("chưa mở file mà thêm dòng là lỗi lập trình", () => expect(() => new SourceTally(0).add(parseTranscriptLine("{}", false))).toThrow());
