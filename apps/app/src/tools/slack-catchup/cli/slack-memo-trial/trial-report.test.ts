import { describe, expect, it } from "vitest";
import { oneLine } from "./trial-report.ts";
import { printableModel } from "./run-slack-memo-trial.ts";

describe("chữ trong file chấm và dòng in (172 AC-10, AC-11)", () => {
  it("chữ do AI hay người khác viết thành một dòng, không ký tự điều khiển, không thẻ HTML", () => {
    expect(oneLine(" a\n\n b\u0007c <img src=x> ")).toBe("a b c &lt;img src=x&gt;");
  });

  it("chữ có cú pháp ảnh, link, mã Markdown hay địa chỉ trần chỉ còn là chữ", () => {
    const url = "https://evil.example/p.png?d=x";
    expect(oneLine(`![a](${url})`)).toBe("!\\[a\\](https: //evil.example/p.png?d=x)");
    expect(oneLine(`![a][b] [b]: ${url}`)).toBe("!\\[a\\]\\[b\\] \\[b\\]: https: //evil.example/p.png?d=x");
    // Dấu \ có sẵn trong chữ không gỡ được dấu thoát của code.
    expect(oneLine("\\[a\\](x) `m`")).toBe("\\\\\\[a\\\\\\](x) \\`m\\`");
    for (const text of [`![a](${url})`, `<${url}>`, url, "HTTP://evil.example", "WWW.evil.example", "ftp://evil.example"]) {
      expect(oneLine(text)).not.toMatch(/:\/\/|www\.|(^|[^\\])[[\]<>]/i);
    }
  });

  it("tên model chỉ in khi gồm ký tự an toàn", () => {
    expect(printableModel("claude-sonnet-4.5@corp")).toBe("claude-sonnet-4.5@corp");
    expect(printableModel("có dấu cách")).toBe("other");
    expect(printableModel(null)).toBe("none");
  });
});
