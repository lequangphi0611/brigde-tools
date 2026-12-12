import { describe, expect, it } from "vitest";
import type {
  JiraBaseUrl,
  JiraGateway,
  JiraIssueRead,
  JiraPat,
  JiraUnreachableReason,
  JiraWhoAmI,
  JiraWorklogRead,
  JiraWorklogStarted,
  JiraWorklogWrite,
  JqlDate,
  JqlWindow,
  WorklogWriteRequest,
} from "../jira-gateway.port.ts";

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

// ---- 090: listWorklogs ----

/** Người dùng Jira của token subject (cho `currentUser()` của JQL). */
export const CONTRACT_WORKLOG_ME = { key: "JIRAUSER10101", name: "mai.jira" } as const;
const CONTRACT_OTHER = { key: "JIRAUSER10102", name: "an.jira" } as const;

/** Một worklog Jira dưới test (thời điểm dạng Jira). */
export interface ContractWorklog {
  readonly id: string;
  readonly author: { readonly key?: string; readonly name?: string };
  readonly started: string;
  readonly timeSpentSeconds: number;
}
export interface ContractIssue {
  readonly key: string;
  readonly summary?: string;
  readonly worklogs: readonly ContractWorklog[];
}

/**
 * Dữ liệu Jira dưới test cho token của subject (090 D-3, D-10). `issues`: Jira có hồ sơ giờ VN (ngày Jira của `worklogDate` = ngày lịch
 * UTC+7); ticket ứng viên = có worklog của `CONTRACT_WORKLOG_ME` và có worklog (bất kỳ tác giả) có ngày Jira trong cửa sổ.
 */
export type JiraWorklogsContractScenario =
  | { readonly issues: readonly ContractIssue[] }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

export interface JiraWorklogsContractSubject {
  readonly gateway: JiraGateway;
  readonly baseUrl: JiraBaseUrl;
  /** Token có định danh `CONTRACT_WORKLOG_ME`. */
  readonly token: JiraPat;
  /** Số request mà fake (theo `requests` của nó) hay server cục bộ thật sự nhận. */
  calls(): number;
  close?(): Promise<void>;
}

export interface JiraWorklogsContractOptions {
  create(scenario: JiraWorklogsContractScenario): JiraWorklogsContractSubject | Promise<JiraWorklogsContractSubject>;
  readonly unreachable: readonly JiraUnreachableReason[];
  readonly timeoutMs?: number;
}

const WINDOW: JqlWindow = { from: "2026-12-10" as JqlDate, to: "2026-12-12" as JqlDate };
const wl = (id: string, author: ContractWorklog["author"], started: string, timeSpentSeconds = 3600): ContractWorklog => ({ id, author, started, timeSpentSeconds });

/**
 * Bộ hợp đồng `listWorklogs` (090 AC-16) cho `FakeJiraGateway` và `HttpJiraGateway` (server cục bộ): ticket ứng viên theo JQL, mọi worklog
 * (mọi tác giả) của ứng viên, đếm request, mã lỗi; kết quả không bao giờ mang token, URL, host.
 */
export function runJiraWorklogsContract(name: string, options: JiraWorklogsContractOptions): void {
  const opts = { timeoutMs: options.timeoutMs ?? 30_000 };
  async function read(scenario: JiraWorklogsContractScenario, token?: (s: JiraWorklogsContractSubject) => JiraPat) {
    const s = await options.create(scenario);
    try {
      const result: JiraWorklogRead = await s.gateway.listWorklogs(s.baseUrl, token ? token(s) : s.token, WINDOW, opts);
      const text = JSON.stringify(result);
      for (const secret of [s.token, OTHER_TOKEN, s.baseUrl, new URL(s.baseUrl).hostname]) expect(text).not.toContain(secret);
      return { result, calls: s.calls() };
    } finally {
      await s.close?.();
    }
  }
  const idsOf = (r: JiraWorklogRead) => (r.kind === "ok" ? r.worklogs.map((w) => w.id).sort() : null);

  describe(`JiraGateway.listWorklogs contract: ${name}`, () => {
    it("ticket ứng viên = có worklog của mình + có worklog trong cửa sổ; trả mọi worklog (mọi tác giả) của ứng viên; requests = 1 + số ứng viên", async () => {
      const { result, calls } = await read({
        issues: [
          { key: "ABC-1", summary: "Sửa lỗi đăng nhập", worklogs: [wl("1", CONTRACT_WORKLOG_ME, "2026-12-11T09:00:00.000+0700", 7200), wl("2", CONTRACT_OTHER, "2026-12-11T09:00:00.000+0700")] },
          // Hai điều kiện khớp hai worklog khác nhau: vẫn là ứng viên (như JQL).
          { key: "OPS-7", worklogs: [wl("3", CONTRACT_WORKLOG_ME, "2026-12-01T09:00:00.000+0700"), wl("4", CONTRACT_OTHER, "2026-12-12T23:00:00.000+0700")] },
          { key: "NOT-1", worklogs: [wl("5", CONTRACT_OTHER, "2026-12-11T09:00:00.000+0700")] }, // không có worklog của mình
          { key: "OLD-1", worklogs: [wl("6", CONTRACT_WORKLOG_ME, "2026-12-09T23:59:00.000+0700"), wl("7", CONTRACT_WORKLOG_ME, "2026-12-13T00:00:00.000+0700")] }, // ngoài cửa sổ
        ],
      });
      expect(result).toMatchObject({ kind: "ok", issues: 2, requests: 3 });
      expect(idsOf(result)).toEqual(["1", "2", "3", "4"]);
      expect(calls).toBe(3);
      if (result.kind !== "ok") return;
      expect(result.worklogs.find((w) => w.id === "1")).toEqual({
        id: "1",
        issueKey: "ABC-1",
        issueSummary: "Sửa lỗi đăng nhập",
        author: { key: CONTRACT_WORKLOG_ME.key, name: CONTRACT_WORKLOG_ME.name },
        startedAt: "2026-12-11T02:00:00.000Z",
        timeSpentSeconds: 7200,
      });
      expect(result.worklogs.find((w) => w.id === "3")).toMatchObject({ issueKey: "OPS-7", issueSummary: null });
    });

    it("author chỉ có name → key null; summary sai dạng → null", async () => {
      const { result } = await read({ issues: [{ key: "ABC-1", summary: "a\u0007", worklogs: [wl("1", { name: CONTRACT_WORKLOG_ME.name }, "2026-12-11T09:00:00.000+0700")] }] });
      expect(result).toMatchObject({ kind: "ok", issues: 1, worklogs: [{ id: "1", issueSummary: null, author: { key: null, name: CONTRACT_WORKLOG_ME.name } }] });
    });

    it("không ticket nào → ok rỗng, đúng một request", async () => {
      const { result, calls } = await read({ issues: [] });
      expect(result).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
      expect(calls).toBe(1);
    });

    it("51 ticket ứng viên → too_many_issues, không đọc worklog nào", async () => {
      const issues = Array.from({ length: 51 }, (_, i) => ({ key: `ABC-${i + 1}`, worklogs: [wl(String(i + 1), CONTRACT_WORKLOG_ME, "2026-12-11T09:00:00.000+0700")] }));
      const { result, calls } = await read({ issues });
      expect(result).toEqual({ kind: "too_many_issues", requests: 1 });
      expect(calls).toBe(1);
      const fifty = await read({ issues: issues.slice(0, 50) });
      expect(fifty.result).toMatchObject({ kind: "ok", issues: 50, requests: 51 });
    });

    it.each([
      ["khoá ticket sai dạng", { key: "abc-1", worklogs: [wl("1", CONTRACT_WORKLOG_ME, "2026-12-11T09:00:00.000+0700")] }],
      // Ticket vẫn là ứng viên nhờ worklog đúng; worklog sai dạng nằm trong danh sách worklog của ticket.
      ["started sai dạng", { key: "ABC-1", worklogs: [wl("1", CONTRACT_WORKLOG_ME, "2026-12-11T09:00:00.000+0700"), wl("2", CONTRACT_OTHER, "2026-12-11T09:00:00.000")] }],
    ])("%s → not_jira", async (_name, issue) => {
      const { result } = await read({ issues: [issue] });
      expect(result.kind).toBe("not_jira");
    });

    it("token khác token của subject → unauthorized, một request", async () => {
      const { result, calls } = await read({ issues: [] }, () => OTHER_TOKEN);
      expect(result).toEqual({ kind: "unauthorized", requests: 1 });
      expect(calls).toBe(1);
    });

    it.each([
      [401, { kind: "unauthorized" }],
      [403, { kind: "forbidden" }],
      [400, { kind: "http", status: 400 }],
      [404, { kind: "http", status: 404 }],
      [429, { kind: "http", status: 429 }],
      [500, { kind: "http", status: 500 }],
      [503, { kind: "http", status: 503 }],
    ] as const)("HTTP %i → %j, một request (không thử lại)", async (status, expected) => {
      const { result, calls } = await read({ status });
      expect(result).toEqual({ ...expected, requests: 1 });
      expect(calls).toBe(1);
    });

    it.each([301, 302, 303, 307, 308])("chuyển hướng %i → redirect, không đi theo", async (status) => {
      const { result, calls } = await read({ redirect: status });
      expect(result).toEqual({ kind: "redirect", status, requests: 1 });
      expect(calls).toBe(1);
    });

    it("2xx không phải Jira → not_jira", async () => {
      const { result } = await read({ notJira: true });
      expect(result).toEqual({ kind: "not_jira", requests: 1 });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        const { result } = await read({ unreachable: reason });
        expect(result).toMatchObject({ kind: "unreachable", reason });
      });
    }
  });
}

// ---- 096: readIssue, addWorklog ----

/** Ticket của subject cho mọi kịch bản lỗi (096). */
export const CONTRACT_LOG_KEY = "SM-1";

/**
 * Hành vi Jira dưới test cho token của subject (096 D-7). `issue`: ticket tồn tại (đọc → `ok`, ghi → tạo worklog với tác giả
 * `CONTRACT_WORKLOG_ME`, `started` như đã gửi). Các kịch bản còn lại áp cho cả đọc lẫn ghi vào `CONTRACT_LOG_KEY`; `errorMessages`/`errors`
 * là thân lỗi kiểu Jira.
 */
export type JiraLogContractScenario =
  | { readonly issue: { readonly key: string; readonly summary?: string } }
  | { readonly status: number; readonly errorMessages?: readonly string[]; readonly errors?: Readonly<Record<string, string>> }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

/** Một lần ghi mà fake hay server cục bộ nhận: khoá ticket (từ đường dẫn), query (không `?`), thân JSON đã parse. */
export interface ContractReceivedWrite {
  readonly issueKey: string;
  readonly query: string;
  readonly body: unknown;
}

export interface JiraLogContractSubject {
  readonly gateway: JiraGateway;
  readonly baseUrl: JiraBaseUrl;
  /** Token có định danh `CONTRACT_WORKLOG_ME`. */
  readonly token: JiraPat;
  /** Số request đọc ticket + ghi worklog mà fake hay server cục bộ thật sự nhận. */
  calls(): number;
  received(): readonly ContractReceivedWrite[];
  close?(): Promise<void>;
}

export interface JiraLogContractOptions {
  create(scenario: JiraLogContractScenario): JiraLogContractSubject | Promise<JiraLogContractSubject>;
  readonly unreachable: readonly JiraUnreachableReason[];
  readonly timeoutMs?: number;
}

const LOG_REQUEST: WorklogWriteRequest = { comment: "Sửa form đăng nhập sao-mai/web#12", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 5400 };

/**
 * Bộ hợp đồng `readIssue`/`addWorklog` (096 AC-13) cho `FakeJiraGateway` và `HttpJiraGateway` (server cục bộ): kết quả theo mã, thân ghi đúng
 * ba khoá (không `author`), đúng một request (không thử lại), thông điệp lỗi đã làm sạch; kết quả không bao giờ mang token, URL, host.
 */
export function runJiraLogContract(name: string, options: JiraLogContractOptions): void {
  const opts = { timeoutMs: options.timeoutMs ?? 10_000 };
  async function run<T>(scenario: JiraLogContractScenario, call: (s: JiraLogContractSubject) => Promise<T>) {
    const s = await options.create(scenario);
    try {
      const result = await call(s);
      const text = JSON.stringify(result);
      for (const secret of [s.token, OTHER_TOKEN, s.baseUrl, new URL(s.baseUrl).hostname]) expect(text).not.toContain(secret);
      return { result, calls: s.calls(), received: s.received() };
    } finally {
      await s.close?.();
    }
  }
  const read = (scenario: JiraLogContractScenario, key = CONTRACT_LOG_KEY, token?: JiraPat) => run<JiraIssueRead>(scenario, (s) => s.gateway.readIssue(s.baseUrl, token ?? s.token, key, opts));
  const write = (scenario: JiraLogContractScenario, key = CONTRACT_LOG_KEY, token?: JiraPat, request: WorklogWriteRequest = LOG_REQUEST) =>
    run<JiraWorklogWrite>(scenario, (s) => s.gateway.addWorklog(s.baseUrl, token ?? s.token, key, request, opts));
  const EXISTS: JiraLogContractScenario = { issue: { key: CONTRACT_LOG_KEY, summary: "Sao Mai dev" } };

  describe(`JiraGateway.readIssue contract: ${name}`, () => {
    it("ticket tồn tại → ok với key và summary, đúng một request", async () => {
      const { result, calls } = await read(EXISTS);
      expect(result).toEqual({ kind: "ok", key: CONTRACT_LOG_KEY, summary: "Sao Mai dev" });
      expect(calls).toBe(1);
    });

    it("không summary → summary null", async () => {
      expect((await read({ issue: { key: "OPS-7" } }, "OPS-7")).result).toEqual({ kind: "ok", key: "OPS-7", summary: null });
    });

    it("ticket không tồn tại → not_found; token khác → unauthorized", async () => {
      expect((await read(EXISTS, "SM-404")).result).toEqual({ kind: "not_found" });
      expect((await read(EXISTS, CONTRACT_LOG_KEY, OTHER_TOKEN)).result).toEqual({ kind: "unauthorized" });
    });

    it.each([
      [401, { kind: "unauthorized" }],
      [403, { kind: "forbidden" }],
      [404, { kind: "not_found" }],
      [400, { kind: "http", status: 400 }],
      [500, { kind: "http", status: 500 }],
      [503, { kind: "http", status: 503 }],
    ] as const)("HTTP %i → %j, một request (không thử lại)", async (status, expected) => {
      const { result, calls } = await read({ status });
      expect(result).toEqual(expected);
      expect(calls).toBe(1);
    });

    it.each([301, 302, 307])("chuyển hướng %i → redirect, không đi theo", async (status) => {
      const { result, calls } = await read({ redirect: status });
      expect(result).toEqual({ kind: "redirect", status });
      expect(calls).toBe(1);
    });

    it("2xx không phải Jira → not_jira", async () => {
      expect((await read({ notJira: true })).result).toEqual({ kind: "not_jira" });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        expect((await read({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
      });
    }
  });

  describe(`JiraGateway.addWorklog contract: ${name}`, () => {
    it("tạo được → created (id chữ số, startedAt ISO UTC, tác giả là chủ token); thân đúng ba khoá, không author, không query; một request", async () => {
      const { result, calls, received } = await write(EXISTS);
      expect(result).toMatchObject({
        kind: "created",
        worklog: { startedAt: "2026-12-11T02:00:00.000Z", author: { key: CONTRACT_WORKLOG_ME.key, name: CONTRACT_WORKLOG_ME.name }, timeSpentSeconds: 5400 },
      });
      if (result.kind === "created") expect(result.worklog.id).toMatch(/^\d+$/);
      expect(calls).toBe(1);
      expect(received).toEqual([{ issueKey: CONTRACT_LOG_KEY, query: "", body: { comment: LOG_REQUEST.comment, started: LOG_REQUEST.started, timeSpentSeconds: 5400 } }]);
      expect(Object.keys(received[0]?.body as object)).toEqual(["comment", "started", "timeSpentSeconds"]);
    });

    it("object yêu cầu có trường thừa (author) → thân vẫn đúng ba khoá", async () => {
      const sneaky = { ...LOG_REQUEST, author: { key: "khac.k" }, updateAuthor: "x" } as WorklogWriteRequest;
      const { received } = await write(EXISTS, CONTRACT_LOG_KEY, undefined, sneaky);
      expect(received.map((r) => r.body)).toEqual([{ comment: LOG_REQUEST.comment, started: LOG_REQUEST.started, timeSpentSeconds: 5400 }]);
    });

    it("ticket không tồn tại → not_found; token khác → unauthorized; mỗi lần một request", async () => {
      const a = await write(EXISTS, "SM-404");
      expect([a.result, a.calls]).toEqual([{ kind: "not_found" }, 1]);
      const b = await write(EXISTS, CONTRACT_LOG_KEY, OTHER_TOKEN);
      expect([b.result, b.calls]).toEqual([{ kind: "unauthorized" }, 1]);
    });

    it("400 có errorMessages/errors → rejected với thông điệp đã làm sạch (≤ 3 câu, bỏ ký tự điều khiển, không khoá của errors)", async () => {
      const { result, calls } = await write({ status: 400, errorMessages: ["Ticket đang\u0000 ở\n kỳ đã khoá", ""], errors: { timeLogged: "  Sai   thời gian ", started: "Ngày sai", x: "thừa" } });
      expect(result).toEqual({ kind: "rejected", status: 400, messages: ["Ticket đang ở kỳ đã khoá", "Sai thời gian", "Ngày sai"] });
      expect(calls).toBe(1);
    });

    it.each([
      [{ status: 401 }, { kind: "unauthorized" }],
      [{ status: 403, errorMessages: ["Không có quyền log"] }, { kind: "forbidden", messages: ["Không có quyền log"] }],
      [{ status: 404 }, { kind: "not_found" }],
      [{ status: 409 }, { kind: "http", status: 409, messages: [] }],
      [{ status: 500, errorMessages: ["Lỗi nội bộ"] }, { kind: "http", status: 500, messages: ["Lỗi nội bộ"] }],
      [{ status: 503 }, { kind: "http", status: 503, messages: [] }],
    ] as const)("%j → %j, một request (không thử lại)", async (scenario, expected) => {
      const { result, calls } = await write(scenario);
      expect(result).toEqual(expected);
      expect(calls).toBe(1);
    });

    it.each([301, 302, 307, 308])("chuyển hướng %i → redirect, không đi theo", async (status) => {
      const { result, calls } = await write({ redirect: status });
      expect(result).toEqual({ kind: "redirect", status });
      expect(calls).toBe(1);
    });

    it("2xx thân sai dạng → not_jira (Jira có thể đã tạo)", async () => {
      expect((await write({ notJira: true })).result).toEqual({ kind: "not_jira" });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        expect((await write({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
      });
    }
  });
}
