import { describe, expect, it } from "vitest";
import type { AiApiCheck, EnvironmentReport } from "../domain/environment-report.ts";
import { formatCheckLine } from "./check-line.ts";

const at = "2026-12-01T03:00:00.000Z";
const cli = { provider: "claude-cli" } as const;

describe("formatCheckLine (AC-22)", () => {
  it("OK cả hai", () => {
    expect(formatCheckLine({ checkedAt: at, github: { status: "ok", login: "u" }, claudeCli: { status: "ok", version: "1" }, ai: cli })).toBe(
      "[check] gh=OK claude=OK provider=claude-cli",
    );
  });
  it("lỗi kèm mã và field", () => {
    expect(formatCheckLine({ checkedAt: at, github: { status: "fail", reason: "not_authenticated" }, claudeCli: { status: "config_problem", code: "config_missing" }, ai: cli })).toBe(
      "[check] gh=FAIL:not_authenticated claude=FAIL:config_missing provider=claude-cli",
    );
    expect(formatCheckLine({ checkedAt: at, github: { status: "ok", login: "u" }, claudeCli: { status: "config_problem", code: "config_invalid", field: "timeoutSeconds" }, ai: cli })).toBe(
      "[check] gh=OK claude=FAIL:config_invalid:timeoutSeconds provider=claude-cli",
    );
    expect(formatCheckLine({ checkedAt: at, github: { status: "ok", login: "u" }, claudeCli: { status: "not_runnable", reason: "not_found" }, ai: cli })).toBe(
      "[check] gh=OK claude=FAIL:not_found provider=claude-cli",
    );
  });
  it("không chứa login, host, đường dẫn, phiên bản", () => {
    const secret: EnvironmentReport = { checkedAt: at, github: { status: "ok", login: "secret-login" }, claudeCli: { status: "ok", version: "9.9.9-secret" }, ai: cli };
    const line = formatCheckLine(secret);
    for (const s of ["secret-login", "9.9.9", "ghes.example", "/", "\\"]) expect(line).not.toContain(s);
  });
});

describe("072 AC-11 dòng [check] biết provider", () => {
  const withApi = (api: AiApiCheck): EnvironmentReport => ({
    checkedAt: at,
    github: { status: "ok", login: "u" },
    claudeCli: { status: "not_runnable", reason: "not_found" },
    ai: { provider: "anthropic-api", api },
  });

  it.each<[AiApiCheck, string]>([
    [{ status: "ok", modelListed: true }, "api=OK"],
    [{ status: "ok", modelListed: false }, "api=OK:model_unlisted"],
    [{ status: "not_configured", reason: "base_url_needs_reentry" }, "api=FAIL:not_configured:base_url_needs_reentry"],
    [{ status: "not_configured", reason: "key_not_set" }, "api=FAIL:not_configured:key_not_set"],
    [{ status: "fail", result: "key_rejected", httpStatus: 401 }, "api=FAIL:key_rejected:401"],
    [{ status: "fail", result: "gateway_error", httpStatus: 503 }, "api=FAIL:gateway_error:503"],
    [{ status: "fail", result: "unreachable", network: "tls_untrusted" }, "api=FAIL:unreachable:tls_untrusted"],
    [{ status: "fail", result: "bad_response" }, "api=FAIL:bad_response"],
  ])("%j → %s; phần trước provider giữ như 009", (api, tail) => {
    expect(formatCheckLine(withApi(api))).toBe(`[check] gh=OK claude=FAIL:not_found provider=anthropic-api ${tail}`);
  });

  it("không chứa token, URL, host, model, dấu vân", () => {
    for (const api of [{ status: "ok", modelListed: false }, { status: "fail", result: "unreachable", network: "dns" }] as const) {
      const line = formatCheckLine(withApi(api));
      for (const s of ["sk-test", "0123456789abcdef", "https:", "litellm.corp-test.local", "corp/Fast-Alias@2", "/", "\\"]) expect(line).not.toContain(s);
      expect(line).not.toMatch(/\b[0-9a-f]{8}\b/);
    }
  });
});
