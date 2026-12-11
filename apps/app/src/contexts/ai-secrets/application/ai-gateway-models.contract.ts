import { describe, expect, it } from "vitest";
import type { AiAuthHeader } from "../domain/ai-key.ts";
import type { AiGatewayModels, GatewayTarget } from "./ai-gateway-models.port.ts";

/** Hành vi của gateway dưới test (fake: kịch bản harness; adapter: phản hồi của `fetch` tiêm). */
export type GatewayContractScenario = { models: string[] } | { status: number } | { unreachable: "dns" | "tls_untrusted" } | { badResponse: true };

export interface GatewayContractSubject {
  gateway: AiGatewayModels;
  /** Số lần gateway (fake) hay `fetch` (adapter) thật sự được gọi. */
  calls(): number;
  lastAuthHeader(): AiAuthHeader | null;
}

const TOKEN = "sk-test-0123456789abcdefWXYZ";
const URL_ = "https://litellm.corp-test.local";
const target = (authHeader: AiAuthHeader = "bearer"): GatewayTarget => ({ baseUrl: URL_, token: TOKEN, authHeader });
const opts = { timeoutMs: 15_000 };
const noSecret = (v: unknown) => expect(JSON.stringify(v)).not.toMatch(/0123456789abcdef|corp-test/);

/** Bộ hợp đồng chung cho mọi `AiGatewayModels` (068, AC-17): fake và adapter thật (fetch tiêm) chạy cùng bộ case. */
export function runAiGatewayModelsContract(name: string, options: { create: (scenario: GatewayContractScenario) => GatewayContractSubject }): void {
  describe(`AiGatewayModels contract: ${name}`, () => {
    it("ok: trả id nguyên văn, đúng thứ tự, không gộp trùng; một lần gọi", async () => {
      const s = options.create({ models: ["corp/Fast-Alias@2", "claude-sonnet-x", "gpt-4o", "corp/Fast-Alias@2"] });
      const r = await s.gateway.list(target(), opts);
      expect(r).toEqual({ kind: "ok", ids: ["corp/Fast-Alias@2", "claude-sonnet-x", "gpt-4o", "corp/Fast-Alias@2"] });
      expect(s.calls()).toBe(1);
      noSecret(r);
    });

    it("ok rỗng", async () => {
      expect(await options.create({ models: [] }).gateway.list(target(), opts)).toEqual({ kind: "ok", ids: [] });
    });

    it("kiểu header được dùng đúng", async () => {
      const s = options.create({ models: ["a"] });
      expect(s.lastAuthHeader()).toBeNull();
      await s.gateway.list(target("bearer"), opts);
      expect(s.lastAuthHeader()).toBe("bearer");
      await s.gateway.list(target("x-api-key"), opts);
      expect(s.lastAuthHeader()).toBe("x-api-key");
      expect(s.calls()).toBe(2);
    });

    it.each([302, 401, 403, 404, 405, 429, 400, 500, 503])("HTTP %i → { kind: http, status }, một lần gọi, không lộ bí mật", async (status) => {
      const s = options.create({ status });
      const r = await s.gateway.list(target(), opts);
      expect(r).toEqual({ kind: "http", status });
      expect(s.calls()).toBe(1);
      noSecret(r);
    });

    it("2xx sai dạng → bad_response", async () => {
      expect(await options.create({ badResponse: true }).gateway.list(target(), opts)).toEqual({ kind: "bad_response" });
    });

    it.each(["dns", "tls_untrusted"] as const)("không có HTTP response (%s) → unreachable + cause (mã an toàn hoặc null), không ném", async (reason) => {
      const r = await options.create({ unreachable: reason }).gateway.list(target(), opts);
      expect(r).toMatchObject({ kind: "unreachable", reason });
      expect(Object.keys(r).sort()).toEqual(["cause", "kind", "reason"]);
      const cause = (r as { cause: unknown }).cause;
      expect(cause === null || (typeof cause === "string" && /^(other|[A-Z][A-Z0-9_]{1,40})$/.test(cause))).toBe(true);
      noSecret(r);
    });
  });
}
