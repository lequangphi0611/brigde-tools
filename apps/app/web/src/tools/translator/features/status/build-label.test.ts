import { describe, expect, it } from "vitest";
import { buildLabel } from "./build-label.ts";

describe("buildLabel (020a AC-3, AC-4)", () => {
  it("bản đã cài: version + 7 ký tự đầu commit", () => {
    expect(buildLabel({ version: "20261203-101500", commit: "abc1234def" })).toEqual({ version: "20261203-101500", commit: "abc1234" });
  });
  it("không có commit", () => {
    expect(buildLabel({ version: "20261203-101500", commit: null })).toEqual({ version: "20261203-101500", commit: null });
  });
  it("dev → chạy từ mã nguồn, không commit", () => {
    expect(buildLabel({ version: "dev", commit: null })).toEqual({ version: "Chạy từ mã nguồn", commit: null });
  });
  it("unknown → không rõ phiên bản, không commit", () => {
    expect(buildLabel({ version: "unknown", commit: "abc1234" })).toEqual({ version: "Không rõ phiên bản", commit: null });
  });
});
