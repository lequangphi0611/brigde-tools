import { describe, expect, it } from "vitest";
import { oneLine } from "./trial-report.ts";
import { printableModel } from "./run-slack-memo-trial.ts";

describe("chữ trong file chấm và dòng in (147 AC-10, AC-11)", () => {
  it("chữ do AI hay người khác viết thành một dòng, không ký tự điều khiển, không thẻ HTML", () => {
    expect(oneLine(" a\n\n b\u0007c <img src=x> ")).toBe("a b c &lt;img src=x&gt;");
  });

  it("tên model chỉ in khi gồm ký tự an toàn", () => {
    expect(printableModel("claude-sonnet-4.5@corp")).toBe("claude-sonnet-4.5@corp");
    expect(printableModel("có dấu cách")).toBe("other");
    expect(printableModel(null)).toBe("none");
  });
});
