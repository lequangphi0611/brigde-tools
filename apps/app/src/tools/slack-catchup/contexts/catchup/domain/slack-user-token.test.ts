import { describe, expect, it } from "vitest";
import { parseSlackUserToken } from "./slack-user-token.ts";

describe("user token Slack (170 AC-4)", () => {
  it("nhận token xoxp- hợp lệ, bỏ khoảng trắng hai đầu", () => {
    const r = parseSlackUserToken("  xoxp-1234567890-abcDEF  ");
    expect(r).toEqual({ ok: true, token: "xoxp-1234567890-abcDEF" });
  });

  it("bot token, app token, chuỗi rỗng không phải user token", () => {
    for (const t of ["xoxb-1234567890-abc", "xapp-1-abc", "", "XOXP-1234567890"]) {
      expect(parseSlackUserToken(t)).toEqual({ ok: false, reason: "token_not_user" });
    }
  });

  it("ký tự lạ hoặc độ dài sai thì không hợp lệ", () => {
    for (const t of ["xoxp-123 456 7890", "xoxp-1234567890\r\nx: y", "xoxp-short", `xoxp-${"a".repeat(251)}`, "xoxp-1234567890é"]) {
      expect(parseSlackUserToken(t)).toEqual({ ok: false, reason: "token_invalid" });
    }
  });
});
