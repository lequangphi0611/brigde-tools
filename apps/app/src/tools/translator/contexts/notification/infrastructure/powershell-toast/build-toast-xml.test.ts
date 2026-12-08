import { describe, expect, it } from "vitest";
import { buildToastXml, escapeXml } from "./build-toast-xml.ts";

describe("escapeXml", () => {
  it("escape 5 ký tự và bỏ ký tự không hợp lệ", () => {
    expect(escapeXml(`<>&"'\u0001\uD800ok`)).toBe("&lt;&gt;&amp;&quot;&apos;ok");
  });
  it("giữ tiếng Việt, Nhật và ký tự ngoài BMP", () => {
    expect(escapeXml("Lỗi 日本語 😀")).toBe("Lỗi 日本語 😀");
  });
});

describe("buildToastXml", () => {
  it("dựng toast protocol với hai text, mọi giá trị đã escape", () => {
    const xml = buildToastXml({ title: "</text><script>&\"'\u0001", body: "a<>&b", openUrl: "http://localhost:4317/issues/x?a=1&b=2" });
    expect(xml).toBe(
      `<toast activationType="protocol" launch="http://localhost:4317/issues/x?a=1&amp;b=2"><visual><binding template="ToastGeneric">` +
        `<text>&lt;/text&gt;&lt;script&gt;&amp;&quot;&apos;</text><text>a&lt;&gt;&amp;b</text></binding></visual></toast>`,
    );
    expect(xml.match(/<text>/g)).toHaveLength(2);
  });
});
