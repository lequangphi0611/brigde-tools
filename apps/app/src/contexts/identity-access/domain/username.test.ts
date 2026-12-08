import { describe, expect, it } from "vitest";
import { parseUsername } from "./username.ts";

describe("029 AC-1 parseUsername", () => {
  it("hợp lệ, trả username đã trim và usernameKey chữ thường", () => {
    expect(parseUsername("octo-cat")).toEqual({ ok: true, username: "octo-cat", usernameKey: "octo-cat" });
    expect(parseUsername("  Octo_Cat  ")).toEqual({ ok: true, username: "Octo_Cat", usernameKey: "octo_cat" });
    expect(parseUsername("a").ok).toBe(true);
    expect(parseUsername("a".repeat(39)).ok).toBe(true);
  });

  it.each(["", "   ", "a".repeat(40), "-abc", "abc-", "_abc", "abc_", "a--b", "a b", "tên", "a.b", "a@b"])("%j → invalid_username", (input) => {
    expect(parseUsername(input)).toEqual({ ok: false, error: "invalid_username" });
  });
});
