import { describe, expect, it } from "vitest";
import { commitFromSource } from "./commit-from-source.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("commitFromSource", () => {
  it("lấy hậu tố tên thư mục", () => {
    expect(commitFromSource(`brigde-tools-${SHA}`, undefined)).toEqual({ ok: true, commit: SHA });
  });
  it("cờ thắng tên thư mục", () => {
    expect(commitFromSource(`brigde-tools-${SHA}`, "abc1234")).toEqual({ ok: true, commit: "abc1234" });
  });
  it("không có gì: null", () => {
    expect(commitFromSource("brigde-tools-main", undefined)).toEqual({ ok: true, commit: null });
    expect(commitFromSource("brigde-tools-abc12", undefined)).toEqual({ ok: true, commit: null });
  });
  it.each(["xyz", "abc12", "ABCDEF1", "a".repeat(41), ""])("cờ sai dạng %j", (flag) => {
    expect(commitFromSource("x", flag)).toEqual({ ok: false });
  });
});
