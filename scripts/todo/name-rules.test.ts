import { describe, expect, it } from "vitest";
import { parseStickyName } from "../../apps/app/src/tools/todo/contexts/task-board/domain/sticky.ts";
import { parseTaskTitle } from "../../apps/app/src/tools/todo/contexts/task-board/domain/todo-task.ts";
import { checkStickyName, checkTaskTitle } from "../../apps/app/web/src/tools/todo/features/board/board-logic.ts";

/** Web không import được server, nên luật tên ở web là bản sao: chữ web gửi đi phải được domain nhận nguyên văn (145 AC-8, AC-19). */
const FORBIDDEN_SAMPLES = ["\t", "\n", "\r\n", "\u0000", "\u007f", "\u0085", "\u2028", "\u2029", "\ud800", "\udfff"];
const samples = [
  ...FORBIDDEN_SAMPLES.flatMap((c) => [`a${c}b`, `${c}a${c}`, c]),
  "a\t\n\u2028b",
  "  Họp 1-1  ",
  "Ho\u0323p",
  "e\ud800\u0301",
  "😀 日本語",
  "a".repeat(40),
  "a".repeat(41),
  "a".repeat(200),
  `${"a".repeat(200)}\t`,
  "a".repeat(201),
];

describe("chữ web gửi đi khớp luật domain", () => {
  it("tab, xuống dòng và ký tự điều khiển thành một dấu cách, surrogate lẻ bị bỏ", () => {
    expect(checkTaskTitle("a\t\n\u2028b")).toEqual({ kind: "ok", text: "a b" });
    expect(checkTaskTitle("\ta\ud800b\u0000")).toEqual({ kind: "ok", text: "ab" });
    expect(checkStickyName("\t\n")).toEqual({ kind: "empty" });
  });

  it.each([
    ["việc", checkTaskTitle, (t: string) => parseTaskTitle(t)],
    ["sticky", checkStickyName, (t: string) => parseStickyName(t)],
  ] as const)("tên %s", (_label, check, parse) => {
    for (const raw of samples) {
      const web = check(raw);
      if (web.kind === "ok") expect(parse(web.text), JSON.stringify(raw)).toMatchObject({ ok: true });
      if (web.kind === "ok") expect(Object.values(parse(web.text)), JSON.stringify(raw)).toContain(web.text);
      else expect(parse(raw.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/gu, "")).ok, JSON.stringify(raw)).toBe(false);
    }
  });
});
