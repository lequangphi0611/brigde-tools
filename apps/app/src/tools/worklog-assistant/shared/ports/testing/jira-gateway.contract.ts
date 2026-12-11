import { describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraGateway, JiraPat, JiraUnreachableReason, JiraWhoAmI } from "../jira-gateway.port.ts";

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

/** Hành vi `myself` của Jira dưới test cho token của subject (089 D-2, D-9). Cùng dạng kịch bản của harness `POST …/jira/myself`. */
export type JiraMyselfContractScenario =
  | { readonly user: { readonly key: string; readonly name: string; readonly displayName?: string } }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

export interface JiraWhoAmIContractSubject {
  readonly gateway: JiraGateway;
  readonly baseUrl: JiraBaseUrl;
  /** Token mà kịch bản áp cho (fake: khoá của bảng; adapter: server cục bộ chỉ nhận `Bearer <token>` này). */
  readonly token: JiraPat;
  /** Số lần fake hay server cục bộ thật sự nhận lời gọi `whoAmI`. */
  calls(): number;
  close?(): Promise<void>;
}

export interface JiraWhoAmIContractOptions {
  create(scenario: JiraMyselfContractScenario): JiraWhoAmIContractSubject | Promise<JiraWhoAmIContractSubject>;
  readonly unreachable: readonly JiraUnreachableReason[];
  readonly timeoutMs?: number;
}

/** Token khác token của subject (cùng dạng PAT); Jira coi là sai → 401. */
const OTHER_TOKEN = "contract-other-pat-0123456789abcdefZZZZ" as JiraPat;

/**
 * Bộ hợp đồng `whoAmI` (089 AC-19) cho `FakeJiraGateway` và `HttpJiraGateway` (server cục bộ): đúng một lần gọi, không thử lại, token lạ
 * → `unauthorized`; kết quả không bao giờ mang token, URL hay host.
 */
export function runJiraWhoAmIContract(name: string, options: JiraWhoAmIContractOptions): void {
  const opts = { timeoutMs: options.timeoutMs ?? 10_000 };
  async function who(scenario: JiraMyselfContractScenario, tokens?: (s: JiraWhoAmIContractSubject) => JiraPat[]) {
    const s = await options.create(scenario);
    try {
      const results: JiraWhoAmI[] = [];
      for (const token of tokens ? tokens(s) : [s.token]) results.push(await s.gateway.whoAmI(s.baseUrl, token, opts));
      const host = new URL(s.baseUrl).hostname;
      for (const r of results) {
        const text = JSON.stringify(r);
        for (const secret of [s.token, OTHER_TOKEN, s.baseUrl, host]) expect(text).not.toContain(secret);
      }
      return { results, calls: s.calls() };
    } finally {
      await s.close?.();
    }
  }

  describe(`JiraGateway.whoAmI contract: ${name}`, () => {
    it("myself đủ trường → ok với định danh, đúng một lần gọi", async () => {
      const { results, calls } = await who({ user: { key: "JIRAUSER10101", name: "mai.jira", displayName: "Mai Nguyen (Jira)" } });
      expect(results[0]).toEqual({ kind: "ok", identity: { key: "JIRAUSER10101", name: "mai.jira", displayName: "Mai Nguyen (Jira)" } });
      expect(calls).toBe(1);
    });

    it("không displayName → displayName null", async () => {
      const { results } = await who({ user: { key: "k1", name: "n1" } });
      expect(results[0]).toEqual({ kind: "ok", identity: { key: "k1", name: "n1", displayName: null } });
    });

    it("token khác token đã đăng ký → unauthorized (Jira trả 401), một lần gọi", async () => {
      const { results, calls } = await who({ user: { key: "k1", name: "n1" } }, () => [OTHER_TOKEN]);
      expect(results[0]).toEqual({ kind: "unauthorized" });
      expect(calls).toBe(1);
    });

    it("HTTP 401 → unauthorized, một lần gọi (không thử lại)", async () => {
      const { results, calls } = await who({ status: 401 });
      expect(results[0]).toEqual({ kind: "unauthorized" });
      expect(calls).toBe(1);
    });

    it("HTTP 403 → forbidden, một lần gọi", async () => {
      const { results, calls } = await who({ status: 403 });
      expect(results[0]).toEqual({ kind: "forbidden" });
      expect(calls).toBe(1);
    });

    it.each([400, 404, 429, 500, 502, 503])("HTTP %i → http kèm mã, một lần gọi (không thử lại)", async (status) => {
      const { results, calls } = await who({ status });
      expect(results[0]).toEqual({ kind: "http", status });
      expect(calls).toBe(1);
    });

    it.each([301, 302, 303, 307, 308])("chuyển hướng %i → redirect, không đi theo", async (status) => {
      const { results, calls } = await who({ redirect: status });
      expect(results[0]).toEqual({ kind: "redirect", status });
      expect(calls).toBe(1);
    });

    it("2xx không phải Jira → not_jira", async () => {
      const { results } = await who({ notJira: true });
      expect(results[0]).toEqual({ kind: "not_jira" });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        const { results } = await who({ unreachable: reason });
        expect(results[0]).toEqual({ kind: "unreachable", reason });
      });
    }

    it("mỗi lần whoAmI đúng một lần gọi", async () => {
      const { results, calls } = await who({ user: { key: "k1", name: "n1" } }, (s) => [s.token, s.token]);
      expect(results.map((r) => r.kind)).toEqual(["ok", "ok"]);
      expect(calls).toBe(2);
    });
  });
}
