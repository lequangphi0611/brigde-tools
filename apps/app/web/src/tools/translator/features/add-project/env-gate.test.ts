import { describe, expect, it } from "vitest";
import type { EnvironmentDto } from "../status/index.ts";
import { envGate, shouldAutoCheck } from "./env-gate.ts";

const base: EnvironmentDto = { state: "done", checkedAt: "2026-12-01T03:00:00Z", ghHost: "ghes.example", github: { status: "ok", login: "u" }, claudeCli: { status: "ok", version: "1" }, claudeCliConfigPath: "/c", aiProvider: "claude-cli", aiApi: null, aiCheckedProvider: null };

describe("envGate", () => {
  it("cả hai OK: đi tiếp, không cảnh báo", () => {
    expect(envGate(base, false)).toEqual({ github: "ok", claude: "ok", busy: false, canContinue: true, claudeWarning: false });
  });
  it("gh lỗi: chặn Tiếp tục", () => {
    const g = envGate({ ...base, github: { status: "fail", reason: "not_authenticated" } }, false);
    expect(g.github).toBe("fail");
    expect(g.canContinue).toBe(false);
  });
  it("Claude lỗi: vẫn đi tiếp, có cảnh báo", () => {
    const g = envGate({ ...base, claudeCli: { status: "not_runnable", reason: "not_found" } }, false);
    expect(g.claude).toBe("fail");
    expect(g.canContinue).toBe(true);
    expect(g.claudeWarning).toBe(true);
  });
  it("đang kiểm (server hoặc yêu cầu đang bay): chặn, cả hai hàng checking, không cảnh báo", () => {
    for (const g of [envGate({ ...base, state: "checking" }, false), envGate(base, true)]) {
      expect(g).toMatchObject({ github: "checking", claude: "checking", busy: true, canContinue: false, claudeWarning: false });
    }
  });
  it("chưa kiểm hoặc chưa có dữ liệu: never, chặn", () => {
    expect(envGate({ ...base, state: "never", github: null, claudeCli: null }, false)).toMatchObject({ github: "never", canContinue: false });
    expect(envGate(null, false)).toMatchObject({ github: "never", canContinue: false });
  });
});

describe("shouldAutoCheck", () => {
  it("chỉ khi state = never", () => {
    expect(shouldAutoCheck({ ...base, state: "never" })).toBe(true);
    expect(shouldAutoCheck(base)).toBe(false);
    expect(shouldAutoCheck({ ...base, state: "checking" })).toBe(false);
    expect(shouldAutoCheck(null)).toBe(false);
  });
});
