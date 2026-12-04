import { describe, expect, it } from "vitest";
import { DEV_BUILD_INFO, UNKNOWN_BUILD_INFO, parseBuildInfo, readBuildInfo } from "./build-info.ts";

describe("parseBuildInfo (020a AC-1)", () => {
  it("đọc version + commit", () => {
    const text = JSON.stringify({ version: "20261203-101500", commit: "abc1234def", builtAt: "2026-12-03T10:15:00Z" });
    expect(parseBuildInfo(text)).toEqual({ version: "20261203-101500", commit: "abc1234def" });
  });

  it("commit null hợp lệ; commit thiếu coi như null", () => {
    expect(parseBuildInfo('{"version":"20261203-101500","commit":null}')).toEqual({ version: "20261203-101500", commit: null });
    expect(parseBuildInfo('{"version":"20261203-101500"}')).toEqual({ version: "20261203-101500", commit: null });
  });

  it.each([
    ["không phải JSON", "not json"],
    ["JSON không phải object", "[1]"],
    ["null", "null"],
    ["version sai dạng", '{"version":"1.0","commit":null}'],
    ["version rỗng", '{"version":"","commit":null}'],
    ["version không phải chuỗi", '{"version":5,"commit":null}'],
    ["commit sai dạng", '{"version":"20261203-101500","commit":"xyz"}'],
    ["commit quá ngắn", '{"version":"20261203-101500","commit":"abc12"}'],
    ["commit chữ hoa", '{"version":"20261203-101500","commit":"ABC1234"}'],
  ])("%s → unknown", (_name, text) => {
    expect(parseBuildInfo(text)).toEqual(UNKNOWN_BUILD_INFO);
  });

  it("chịu BOM đầu file", () => {
    expect(parseBuildInfo('﻿{"version":"20261203-101500","commit":null}').version).toBe("20261203-101500");
  });
});

describe("readBuildInfo", () => {
  it("không có file → dev", () => {
    expect(readBuildInfo(() => null)).toEqual(DEV_BUILD_INFO);
    expect(DEV_BUILD_INFO).toEqual({ version: "dev", commit: null });
  });
  it("có file → parse", () => {
    expect(readBuildInfo(() => '{"version":"20261203-101500","commit":null}')).toEqual({ version: "20261203-101500", commit: null });
  });
  it("mặc định đọc build-info.json ở gốc mã nguồn; repo dev không có → dev", () => {
    expect(readBuildInfo()).toEqual(DEV_BUILD_INFO);
  });
});
