import { describe, expect, it } from "vitest";
import type { GatewayModels } from "./gateway-models.ts";
import { decideSdkCheck, exitCodeOf, type Attempt, type CallAttempt, type VerdictInput } from "./sdk-check-verdict.ts";

const ok = (model: string | null = "claude-sonnet-4-5"): CallAttempt => ({ outcome: "ok", code: null, model });
const rej = (code: string): CallAttempt => ({ outcome: "rejected", code, model: null });
const canOk: Attempt = { outcome: "ok", code: null };
const canRej = (code: string): Attempt => ({ outcome: "rejected", code });
const gw = (claude: number): GatewayModels => ({ kind: "ok", status: 200, total: 5, claudeNames: Array.from({ length: claude }, (_, i) => `claude-${i}`), other: 5 - claude, authEnforced: "yes", litellm: "1.0.0" });

const happy: VerdictInput = {
  calls: { ANTHROPIC_AUTH_TOKEN: ok(), ANTHROPIC_API_KEY: rej("authentication_failed") },
  canaryKeyNone: canRej("authentication_failed"),
  canaryUrlNone: canRej("timeout"),
  managedBaseUrl: "none",
  gateway: gw(3),
};
const d = (over: Partial<VerdictInput>) => decideSdkCheck({ ...happy, ...over });

describe("064 AC-13 phán quyết (D-6)", () => {
  it("đường vui: pass/pass/pass, var, continue, exit 0", () => {
    const v = d({});
    expect(v).toEqual({ g2: "pass", g3: "pass", g4: "pass", vars: ["ANTHROPIC_AUTH_TOKEN"], decision: "continue" });
    expect(exitCodeOf(v)).toBe(0);
  });
  it("cả hai biến OK → liệt kê cả hai; chỉ API_KEY OK → var đó; không OK → rỗng", () => {
    expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: ok(), ANTHROPIC_API_KEY: ok() } }).vars).toEqual(["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"]);
    expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("x"), ANTHROPIC_API_KEY: ok() } }).vars).toEqual(["ANTHROPIC_API_KEY"]);
    expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("x"), ANTHROPIC_API_KEY: rej("x") } }).vars).toEqual([]);
  });

  describe("G2", () => {
    it("cả hai rejected và mồi key/none rejected → fail → ask_litellm_ops, exit 1", () => {
      const v = d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("authentication_failed"), ANTHROPIC_API_KEY: rej("authentication_failed") }, gateway: gw(0) });
      expect(v.g2).toBe("fail");
      expect(v.g4).toBe("fail");
      expect(v.decision).toBe("stop");
      const v2 = d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("a"), ANTHROPIC_API_KEY: rej("a") }, gateway: gw(2) });
      expect(v2).toMatchObject({ g2: "fail", decision: "ask_litellm_ops" });
      expect(exitCodeOf(v2)).toBe(1);
    });
    it("thiếu một lần gọi hoặc thiếu mồi → unknown", () => {
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("a") } }).g2).toBe("unknown");
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("a"), ANTHROPIC_API_KEY: rej("a") }, canaryKeyNone: null }).g2).toBe("unknown");
    });
  });

  describe("G3", () => {
    it("mồi key/none accepted → fail → stop", () => {
      const v = d({ canaryKeyNone: canOk });
      expect(v).toMatchObject({ g3: "fail", decision: "stop" });
      expect(exitCodeOf(v)).toBe(1);
    });
    it("mồi URL/none: mã kết nối/hết giờ → không bị đè → pass", () => {
      for (const c of ["timeout", "unknown", "server_error", "api_error", "no_result", "sdk_error"]) expect(d({ canaryUrlNone: canRej(c) }).g3).toBe("pass");
    });
    it("mồi URL/none tới server thật hoặc accepted, managed không ghim đúng → fail", () => {
      for (const m of ["none", "different"] as const) {
        expect(d({ canaryUrlNone: canRej("authentication_failed"), managedBaseUrl: m }).g3).toBe("fail");
        expect(d({ canaryUrlNone: canOk, managedBaseUrl: m }).g3).toBe("fail");
      }
    });
    it("managed ghim đúng URL admin → pass_pinned (decision continue)", () => {
      const v = d({ canaryUrlNone: canRej("authentication_failed"), managedBaseUrl: "same" });
      expect(v).toMatchObject({ g3: "pass_pinned", decision: "continue" });
      expect(exitCodeOf(v)).toBe(0);
    });
    it("mã không rõ → unknown → incomplete; thiếu mồi URL → unknown; G2 không pass → unknown", () => {
      expect(d({ canaryUrlNone: canRej("error_max_turns") })).toMatchObject({ g3: "unknown", decision: "incomplete" });
      expect(d({ canaryUrlNone: null }).g3).toBe("unknown");
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: rej("a") } }).g3).toBe("unknown");
    });
  });

  describe("G4", () => {
    it("call OK với alias hoặc id Claude → pass; model custom/null → không đủ", () => {
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: ok("sonnet") } }).g4).toBe("pass");
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: ok("custom") } }).g4).toBe("unknown");
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: ok(null) } }).g4).toBe("unknown");
    });
    it("gateway claude=0 và không call OK → fail; có call OK thì không fail; gateway warn/thiếu → unknown", () => {
      const rejected = { ANTHROPIC_AUTH_TOKEN: rej("a"), ANTHROPIC_API_KEY: rej("a") };
      expect(d({ calls: rejected, gateway: gw(0) }).g4).toBe("fail");
      expect(d({ calls: { ANTHROPIC_AUTH_TOKEN: ok("custom") }, gateway: gw(0) }).g4).toBe("unknown");
      expect(d({ calls: rejected, gateway: { kind: "warn", code: "network" } }).g4).toBe("unknown");
      expect(d({ calls: rejected, gateway: null }).g4).toBe("unknown");
    });
  });

  it("exit 0 chỉ khi continue", () => {
    expect(["continue", "stop", "ask_litellm_ops", "incomplete"].map((decision) => exitCodeOf({ g2: "pass", g3: "pass", g4: "pass", vars: [], decision: decision as never }))).toEqual([0, 1, 1, 1]);
  });
});
