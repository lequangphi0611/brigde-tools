import { describe, expect, it } from "vitest";
import type { EnvironmentReport } from "../domain/environment-report.ts";
import { formatCheckLine } from "./check-line.ts";

const at = "2026-12-01T03:00:00.000Z";

describe("formatCheckLine (AC-22)", () => {
  it("OK cả hai", () => {
    expect(formatCheckLine({ checkedAt: at, github: { status: "ok", login: "u" }, claudeCli: { status: "ok", version: "1" } })).toBe("[check] gh=OK claude=OK");
  });
  it("lỗi kèm mã và field", () => {
    expect(formatCheckLine({ checkedAt: at, github: { status: "fail", reason: "not_authenticated" }, claudeCli: { status: "config_problem", code: "config_missing" } })).toBe(
      "[check] gh=FAIL:not_authenticated claude=FAIL:config_missing",
    );
    expect(formatCheckLine({ checkedAt: at, github: { status: "ok", login: "u" }, claudeCli: { status: "config_problem", code: "config_invalid", field: "timeoutSeconds" } })).toBe(
      "[check] gh=OK claude=FAIL:config_invalid:timeoutSeconds",
    );
    expect(formatCheckLine({ checkedAt: at, github: { status: "ok", login: "u" }, claudeCli: { status: "not_runnable", reason: "not_found" } })).toBe("[check] gh=OK claude=FAIL:not_found");
  });
  it("không chứa login, host, đường dẫn, phiên bản", () => {
    const secret: EnvironmentReport = { checkedAt: at, github: { status: "ok", login: "secret-login" }, claudeCli: { status: "ok", version: "9.9.9-secret" } };
    const line = formatCheckLine(secret);
    for (const s of ["secret-login", "9.9.9", "ghes.example", "/", "\\"]) expect(line).not.toContain(s);
  });
});
