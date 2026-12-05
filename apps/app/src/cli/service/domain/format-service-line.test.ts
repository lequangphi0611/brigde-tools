import { describe, expect, it } from "vitest";
import { formatServiceDetail, formatServiceLine } from "./format-service-line.ts";

describe("formatServiceLine", () => {
  it("ghép phần, bỏ phần rỗng", () => {
    expect(formatServiceLine("FAIL", "install", "port_in_use", "port=4317")).toBe("[service] FAIL install port_in_use port=4317");
    expect(formatServiceLine("OK", "stop", undefined)).toBe("[service] OK stop");
    expect(formatServiceLine("WARN", "claude_config_missing")).toBe("[service] WARN claude_config_missing");
  });
  it("dòng phụ cho đường dẫn", () => {
    expect(formatServiceDetail("dir", "C:\\tools\\bridge-tools")).toBe("[service] dir=C:\\tools\\bridge-tools");
    expect(formatServiceDetail("log", "x")).toBe("[service] log=x");
  });
});
