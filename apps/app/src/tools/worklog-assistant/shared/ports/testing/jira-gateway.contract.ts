import { describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraGateway, JiraUnreachableReason } from "../jira-gateway.port.ts";

/** Hành vi của Jira dưới test (fake: kịch bản; adapter thật: server `node:http` cục bộ). Cùng dạng kịch bản của harness. */
export type JiraContractScenario =
  | { readonly serverInfo: { readonly version: string; readonly versionNumbers?: number[]; readonly deploymentType?: string } }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

export interface JiraContractSubject {
  readonly gateway: JiraGateway;
  /** Địa chỉ Jira truyền vào `checkServer` (đã chuẩn hoá). */
  readonly baseUrl: JiraBaseUrl;
  /** Số lần gateway (fake) hay server cục bộ (adapter) thật sự nhận request. */
  calls(): number;
  close?(): Promise<void>;
}

export interface JiraContractOptions {
  create(scenario: JiraContractScenario): JiraContractSubject | Promise<JiraContractSubject>;
  /** Lý do `unreachable` subject dựng được (adapter thật không dựng được `tls`/`network` bằng server cục bộ). */
  readonly unreachable: readonly JiraUnreachableReason[];
  readonly timeoutMs?: number;
}

/**
 * Bộ hợp đồng chung cho mọi `JiraGateway` (088 AC-15, ADR-0044): `FakeJiraGateway` và `HttpJiraGateway` (server cục bộ)
 * chạy cùng bộ case. Kết quả không bao giờ mang URL, host hay thân response.
 */
export function runJiraGatewayContract(name: string, options: JiraContractOptions): void {
  const opts = { timeoutMs: options.timeoutMs ?? 10_000 };
  async function probe(scenario: JiraContractScenario, times = 1) {
    const s = await options.create(scenario);
    try {
      const results = [];
      for (let i = 0; i < times; i++) results.push(await s.gateway.checkServer(s.baseUrl, opts));
      const host = new URL(s.baseUrl).hostname;
      for (const r of results) {
        const text = JSON.stringify(r);
        expect(text).not.toContain(s.baseUrl);
        expect(text).not.toContain(host);
      }
      return { results, calls: s.calls() };
    } finally {
      await s.close?.();
    }
  }

  describe(`JiraGateway contract: ${name}`, () => {
    it("serverInfo đủ trường → ok, đúng một lần gọi", async () => {
      const { results, calls } = await probe({ serverInfo: { version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" } });
      expect(results[0]).toEqual({ kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "Server" });
      expect(calls).toBe(1);
    });

    it("serverInfo thiếu versionNumbers, deploymentType → tách từ version, deploymentType null", async () => {
      const { results } = await probe({ serverInfo: { version: "8.13.5" } });
      expect(results[0]).toEqual({ kind: "ok", version: "8.13.5", versionNumbers: [8, 13, 5], deploymentType: null });
    });

    it("Cloud giữ nguyên deploymentType", async () => {
      const { results } = await probe({ serverInfo: { version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" } });
      expect(results[0]).toEqual({ kind: "ok", version: "1001.0.0", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" });
    });

    it.each([401, 403] as const)("HTTP %i → auth_required kèm mã, một lần gọi (không thử lại)", async (status) => {
      const { results, calls } = await probe({ status });
      expect(results[0]).toEqual({ kind: "auth_required", status });
      expect(calls).toBe(1);
    });

    it.each([400, 404, 405, 429, 500, 502, 503])("HTTP %i → http kèm mã, một lần gọi (không thử lại)", async (status) => {
      const { results, calls } = await probe({ status });
      expect(results[0]).toEqual({ kind: "http", status });
      expect(calls).toBe(1);
    });

    it.each([301, 302, 303, 307, 308])("chuyển hướng %i → redirect, không đi theo", async (status) => {
      const { results, calls } = await probe({ redirect: status });
      expect(results[0]).toEqual({ kind: "redirect", status });
      expect(calls).toBe(1);
    });

    it("2xx không phải Jira → not_jira", async () => {
      const { results } = await probe({ notJira: true });
      expect(results[0]).toEqual({ kind: "not_jira" });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        const { results } = await probe({ unreachable: reason });
        expect(results[0]).toEqual({ kind: "unreachable", reason });
      });
    }

    it("mỗi lần checkServer đúng một lần gọi", async () => {
      const { results, calls } = await probe({ serverInfo: { version: "9.12.0" } }, 2);
      expect(results).toHaveLength(2);
      expect(calls).toBe(2);
    });
  });
}
