import { describe, expect, it } from "vitest";
import { createTeeLog } from "./tee-log.ts";

describe("createTeeLog", () => {
  it("giữ nguyên dòng ở stdout và ghi cùng dòng vào file", () => {
    const out: string[] = [];
    const file: string[] = [];
    const log = createTeeLog({ out: (l) => out.push(l), file: { filePath: "x", write: (l) => file.push(l) } });
    log("[poll] OK");
    expect(out).toEqual(["[poll] OK"]);
    expect(file).toEqual(["[poll] OK"]);
  });
  it("không có file (fake/CLI): chỉ stdout", () => {
    const out: string[] = [];
    createTeeLog({ out: (l) => out.push(l) })("a");
    expect(out).toEqual(["a"]);
  });
});
