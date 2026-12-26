import { describe, expect, it } from "vitest";
import { isLink, issueRefOfUrl } from "./issue-link.ts";

describe("192 AC-8: nhận link trong ô tìm", () => {
  it("chữ bắt đầu bằng http(s):// là link, còn lại là từ khoá", () => {
    expect(isLink("https://ghes.example/acme/web/issues/5")).toBe(true);
    expect(isLink("  HTTP://ghes.example/x ")).toBe(true);
    expect(isLink("#123")).toBe(false);
    expect(isLink("xem https://ghes.example")).toBe(false);
    expect(isLink("")).toBe(false);
  });

  it("link issue → repo#số, giữ cả owner; kèm query hay neo vẫn đọc được", () => {
    expect(issueRefOfUrl("https://ghes.example/acme/web/issues/999")).toBe("acme/web#999");
    expect(issueRefOfUrl(" https://ghes.example/acme/web/issues/5#issuecomment-1 ")).toBe("acme/web#5");
  });

  it("không phải link issue → null (server nói lý do khi mở)", () => {
    expect(issueRefOfUrl("https://ghes.example/acme/web/pull/5")).toBeNull();
    expect(issueRefOfUrl("https://ghes.example/acme/web")).toBeNull();
    expect(issueRefOfUrl("https://ghes.example/acme/web/issues/abc")).toBeNull();
  });
});
