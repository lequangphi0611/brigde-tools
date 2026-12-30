import { describe, expect, it } from "vitest";
import type {
  JiraApiToken,
  JiraAuth,
  JiraBaseUrl,
  JiraCloudAuth,
  JiraEmail,
  JiraGateway,
  JiraIssueRead,
  JiraPat,
  JiraUnreachableReason,
  JiraWhoAmI,
  JiraWorklogDelete,
  JiraWorklogEntryRead,
  JiraWorklogRead,
  JiraWorklogStarted,
  JiraWorklogUpdate,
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
  /** (113) Comment thô như Jira Server trả (chuỗi; giá trị khác để kiểm sai dạng); vắng = không có khoá `comment`. */
  readonly comment?: unknown;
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
        comment: null,
      });
      expect(result.worklogs.find((w) => w.id === "3")).toMatchObject({ issueKey: "OPS-7", issueSummary: null });
    });

    it("(113) comment: chuỗi → đã chuẩn hoá; vắng / số / object / rỗng → null; comment sai dạng không làm hỏng lần đọc, cùng số request", async () => {
      const at = "2026-12-11T09:00:00.000+0700";
      const withComment = (id: string, comment: unknown): ContractWorklog => ({ ...wl(id, CONTRACT_WORKLOG_ME, at), comment });
      const { result, calls } = await read({
        issues: [
          {
            key: "ABC-1",
            worklogs: [
              withComment("1", "Sửa form đăng nhập sao-mai/web#12"),
              withComment("2", "  Review PR sao-mai/web#15\r\nvà họp với team <b>QA</b>  "),
              wl("3", CONTRACT_WORKLOG_ME, at),
              withComment("4", "   "),
              withComment("5", 42),
              withComment("6", { text: "không phải chuỗi" }),
              { ...wl("7", CONTRACT_OTHER, at), comment: "Ghi chú riêng của an" },
            ],
          },
        ],
      });
      expect(result).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
      expect(calls).toBe(2);
      if (result.kind !== "ok") return;
      const comments = Object.fromEntries(result.worklogs.map((w) => [w.id, w.comment]));
      expect(comments).toEqual({
        "1": "Sửa form đăng nhập sao-mai/web#12",
        "2": "Review PR sao-mai/web#15\nvà họp với team <b>QA</b>",
        "3": null,
        "4": null,
        "5": null,
        "6": null,
        "7": "Ghi chú riêng của an",
      });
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
      if (result.kind === "created") expect(Object.keys(result.worklog).sort()).toEqual(["author", "id", "startedAt", "timeSpentSeconds"]);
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

// ---- 102: biến thể Jira Cloud (email + API token) ----

/** Người Jira Cloud của subject (102): khớp khi lời gọi mang đúng cặp `email` + `apiToken` của `CONTRACT_CLOUD_AUTH`. */
export const CONTRACT_CLOUD_ME = { accountId: "712020:contract-mai-0001", email: "mai@example.test", displayName: "Mai Nguyễn" } as const;
const CONTRACT_CLOUD_OTHER = { accountId: "712020:contract-an-0002" } as const;

/** Giá trị xác thực Cloud của subject. */
export const CONTRACT_CLOUD_AUTH: JiraCloudAuth = {
  flavor: "cloud",
  email: CONTRACT_CLOUD_ME.email as JiraEmail,
  apiToken: "contract-cloud-token-0123456789abcdefWXYZ" as JiraApiToken,
};

/** Worklog Cloud dưới test: tác giả chỉ có `accountId`. */
export interface ContractCloudWorklog {
  readonly id: string;
  readonly author: { readonly accountId?: string };
  readonly started: string;
  readonly timeSpentSeconds: number;
  /**
   * (113) Comment của worklog: chuỗi = chữ thuần mà subject dựng thành tài liệu ADF (bằng hàm ghi ADF của adapter, không viết ADF ở đây);
   * giá trị khác = comment thô sai dạng, subject trả nguyên; vắng = không có khoá `comment`.
   */
  readonly comment?: unknown;
}
export interface ContractCloudIssue {
  readonly key: string;
  readonly summary?: string;
  readonly worklogs: readonly ContractCloudWorklog[];
}

/**
 * Jira Cloud dưới test (102 D-7): `site` là một site Cloud có người `CONTRACT_CLOUD_ME` (hay `me` thay thế) và các ticket (ticket ứng viên
 * JQL như 090; ghi vào ticket có trong `issues` tạo worklog tác giả `accountId` của mình). Các kịch bản lỗi áp cho mọi phương thức.
 */
export type JiraCloudContractScenario =
  | { readonly site: { readonly me?: { readonly accountId: string; readonly email: string; readonly displayName?: string }; readonly issues: readonly ContractCloudIssue[] } }
  | { readonly status: number }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

export interface JiraCloudContractSubject {
  readonly gateway: JiraGateway;
  readonly baseUrl: JiraBaseUrl;
  /** Số request mà fake (theo kết quả) hay server cục bộ thật sự nhận. */
  calls(): number;
  /** Các lần ghi đã nhận (khoá, query, thân đã parse; dạng `comment` tuỳ subject: fake thuần, adapter ADF). */
  received(): readonly ContractReceivedWrite[];
  close?(): Promise<void>;
}

export interface JiraCloudContractOptions {
  create(scenario: JiraCloudContractScenario): JiraCloudContractSubject | Promise<JiraCloudContractSubject>;
  readonly unreachable: readonly JiraUnreachableReason[];
  readonly timeoutMs?: number;
}

const cwl = (id: string, accountId: string | undefined, started: string, timeSpentSeconds = 3600): ContractCloudWorklog => ({
  id,
  author: accountId === undefined ? {} : { accountId },
  started,
  timeSpentSeconds,
});

/**
 * Bộ hợp đồng biến thể Cloud (102 AC-11) cho `FakeJiraGateway` và `HttpJiraGateway` (server cục bộ): định danh `accountId`, cặp email + API
 * token, worklog theo `accountId`, đọc/ghi ticket, mã lỗi, đúng một request mỗi lỗi; kết quả không bao giờ mang API token, email, URL, host.
 * Các ca HTTP thuần (đường dẫn v3, header Basic, thân search/ADF, phân trang) ở test của adapter.
 */
export function runJiraCloudContract(name: string, options: JiraCloudContractOptions): void {
  const opts = { timeoutMs: options.timeoutMs ?? 10_000 };
  const WRONG_EMAIL: JiraCloudAuth = { ...CONTRACT_CLOUD_AUTH, email: "an@example.test" as JiraEmail };
  const OTHER_API_TOKEN: JiraCloudAuth = { ...CONTRACT_CLOUD_AUTH, apiToken: "contract-cloud-other-0123456789abcdefQRST" as JiraApiToken };
  async function run<T>(scenario: JiraCloudContractScenario, call: (s: JiraCloudContractSubject) => Promise<T>) {
    const s = await options.create(scenario);
    try {
      const result = await call(s);
      const text = JSON.stringify(result);
      for (const secret of [CONTRACT_CLOUD_AUTH.apiToken, CONTRACT_CLOUD_AUTH.email, OTHER_API_TOKEN.apiToken, WRONG_EMAIL.email, "Basic ", s.baseUrl, new URL(s.baseUrl).hostname]) {
        expect(text).not.toContain(secret);
      }
      return { result, calls: s.calls(), received: s.received() };
    } finally {
      await s.close?.();
    }
  }
  const who = (scenario: JiraCloudContractScenario, auth: JiraCloudAuth | JiraPat = CONTRACT_CLOUD_AUTH) => run<JiraWhoAmI>(scenario, (s) => s.gateway.whoAmI(s.baseUrl, auth, opts));
  const list = (scenario: JiraCloudContractScenario, auth: JiraCloudAuth = CONTRACT_CLOUD_AUTH) =>
    run<JiraWorklogRead>(scenario, (s) => s.gateway.listWorklogs(s.baseUrl, auth, WINDOW, opts));
  const read = (scenario: JiraCloudContractScenario, key = CONTRACT_LOG_KEY, auth: JiraCloudAuth = CONTRACT_CLOUD_AUTH) =>
    run<JiraIssueRead>(scenario, (s) => s.gateway.readIssue(s.baseUrl, auth, key, opts));
  const write = (scenario: JiraCloudContractScenario, key = CONTRACT_LOG_KEY, auth: JiraCloudAuth = CONTRACT_CLOUD_AUTH) =>
    run<JiraWorklogWrite>(scenario, (s) => s.gateway.addWorklog(s.baseUrl, auth, key, LOG_REQUEST, opts));
  const SITE: JiraCloudContractScenario = { site: { issues: [{ key: CONTRACT_LOG_KEY, summary: "Sao Mai dev", worklogs: [] }] } };
  const ERRORS = [
    [401, { kind: "unauthorized" }],
    [403, { kind: "forbidden" }],
    [429, { kind: "http", status: 429 }],
    [500, { kind: "http", status: 500 }],
    [503, { kind: "http", status: 503 }],
  ] as const;

  describe(`JiraGateway Cloud contract: ${name}`, () => {
    it("whoAmI: đúng cặp email + API token → ok, key = name = accountId, đúng một lần gọi", async () => {
      const { result, calls } = await who(SITE);
      expect(result).toEqual({ kind: "ok", identity: { key: CONTRACT_CLOUD_ME.accountId, name: CONTRACT_CLOUD_ME.accountId, displayName: CONTRACT_CLOUD_ME.displayName } });
      expect(calls).toBe(1);
    });

    it("whoAmI: không displayName → null; accountId sai dạng → not_jira", async () => {
      const bare = { accountId: "712020:x-1", email: CONTRACT_CLOUD_ME.email };
      expect((await who({ site: { me: bare, issues: [] } })).result).toEqual({ kind: "ok", identity: { key: "712020:x-1", name: "712020:x-1", displayName: null } });
      expect((await who({ site: { me: { ...bare, accountId: "có dấu cách" }, issues: [] } })).result).toEqual({ kind: "not_jira" });
    });

    it("whoAmI: email khác, API token khác, hay PAT (Bearer) cùng chuỗi token → unauthorized, mỗi lần một lần gọi", async () => {
      for (const auth of [WRONG_EMAIL, OTHER_API_TOKEN, CONTRACT_CLOUD_AUTH.apiToken as string as JiraPat]) {
        const { result, calls } = await who(SITE, auth);
        expect(result).toEqual({ kind: "unauthorized" });
        expect(calls).toBe(1);
      }
    });

    it.each(ERRORS)("whoAmI HTTP %i → %j, một lần gọi (không thử lại)", async (status, expected) => {
      const { result, calls } = await who({ status });
      expect(result).toEqual(expected);
      expect(calls).toBe(1);
    });

    it("listWorklogs: ticket ứng viên như JQL; tác giả qua accountId (key = accountId, name null); requests = calls", async () => {
      const { result, calls } = await list({
        site: {
          issues: [
            { key: "ABC-1", summary: "Sửa lỗi đăng nhập", worklogs: [cwl("1", CONTRACT_CLOUD_ME.accountId, "2026-12-11T09:00:00.000+0700", 7200), cwl("2", CONTRACT_CLOUD_OTHER.accountId, "2026-12-11T09:00:00.000+0700")] },
            { key: "NOT-1", worklogs: [cwl("3", CONTRACT_CLOUD_OTHER.accountId, "2026-12-11T09:00:00.000+0700")] },
            { key: "OLD-1", worklogs: [cwl("4", CONTRACT_CLOUD_ME.accountId, "2026-12-01T09:00:00.000+0700")] },
            { key: "APP-2", worklogs: [cwl("5", CONTRACT_CLOUD_ME.accountId, "2026-12-12T08:00:00.000+0700", 1800), cwl("6", undefined, "2026-12-12T09:00:00.000+0700", 60)] },
          ],
        },
      });
      expect(result).toMatchObject({ kind: "ok", issues: 2 });
      if (result.kind !== "ok") return;
      expect(result.requests).toBe(calls);
      expect(result.worklogs.map((w) => w.id).sort()).toEqual(["1", "2", "5", "6"]);
      expect(result.worklogs.find((w) => w.id === "1")).toEqual({
        id: "1",
        issueKey: "ABC-1",
        issueSummary: "Sửa lỗi đăng nhập",
        author: { key: CONTRACT_CLOUD_ME.accountId, name: null },
        startedAt: "2026-12-11T02:00:00.000Z",
        timeSpentSeconds: 7200,
        comment: null,
      });
      expect(result.worklogs.find((w) => w.id === "6")?.author).toEqual({ key: null, name: null });
    });

    it("(113) listWorklogs: comment ADF → chữ đã chuẩn hoá (khứ hồi nhiều dòng); vắng / không phải ADF → null, không làm hỏng lần đọc", async () => {
      const at = "2026-12-11T09:00:00.000+0700";
      const withComment = (id: string, comment: unknown): ContractCloudWorklog => ({ ...cwl(id, CONTRACT_CLOUD_ME.accountId, at), comment });
      const { result, calls } = await list({
        site: {
          issues: [
            {
              key: "SM-1",
              worklogs: [
                withComment("1", "Sửa form đăng nhập"),
                withComment("2", "Dòng 1\nDòng 2 sao-mai/web#20\n\nDòng 4"),
                cwl("3", CONTRACT_CLOUD_ME.accountId, at),
                withComment("4", 42),
                withComment("5", "  có khoảng trắng  "),
              ],
            },
          ],
        },
      });
      expect(result).toMatchObject({ kind: "ok", issues: 1 });
      if (result.kind !== "ok") return;
      expect(result.requests).toBe(calls);
      const comments = Object.fromEntries(result.worklogs.map((w) => [w.id, w.comment]));
      expect(comments).toEqual({ "1": "Sửa form đăng nhập", "2": "Dòng 1\nDòng 2 sao-mai/web#20\n\nDòng 4", "3": null, "4": null, "5": "có khoảng trắng" });
    });

    it("listWorklogs: không ticket nào → ok rỗng; 51 ticket ứng viên → too_many_issues", async () => {
      const empty = await list({ site: { issues: [] } });
      expect(empty.result).toMatchObject({ kind: "ok", issues: 0, worklogs: [] });
      expect(empty.result.requests).toBe(empty.calls);
      const issues = Array.from({ length: 51 }, (_, i) => ({ key: `ABC-${i + 1}`, worklogs: [cwl(String(i + 1), CONTRACT_CLOUD_ME.accountId, "2026-12-11T09:00:00.000+0700")] }));
      const many = await list({ site: { issues } });
      expect(many.result.kind).toBe("too_many_issues");
      expect(many.result.requests).toBe(many.calls);
    });

    it("listWorklogs: accountId sai dạng trong worklog → not_jira; email khác → unauthorized, một request", async () => {
      const bad = await list({ site: { issues: [{ key: "ABC-1", worklogs: [cwl("1", CONTRACT_CLOUD_ME.accountId, "2026-12-11T09:00:00.000+0700"), cwl("2", "có dấu cách", "2026-12-11T09:00:00.000+0700")] }] } });
      expect(bad.result.kind).toBe("not_jira");
      const other = await list(SITE, WRONG_EMAIL);
      expect([other.result, other.calls]).toEqual([{ kind: "unauthorized", requests: 1 }, 1]);
    });

    it.each(ERRORS)("listWorklogs HTTP %i → %j, một request (không thử lại)", async (status, expected) => {
      const { result, calls } = await list({ status });
      expect(result).toEqual({ ...expected, requests: 1 });
      expect(calls).toBe(1);
    });

    it("readIssue: ok với key và summary; không tồn tại → not_found; email khác → unauthorized; mỗi lần một request", async () => {
      const ok = await read(SITE);
      expect([ok.result, ok.calls]).toEqual([{ kind: "ok", key: CONTRACT_LOG_KEY, summary: "Sao Mai dev" }, 1]);
      expect((await read(SITE, "SM-404")).result).toEqual({ kind: "not_found" });
      expect((await read(SITE, CONTRACT_LOG_KEY, WRONG_EMAIL)).result).toEqual({ kind: "unauthorized" });
    });

    it.each([...ERRORS, [404, { kind: "not_found" }]] as const)("readIssue HTTP %i → %j, một request", async (status, expected) => {
      const { result, calls } = await read({ status });
      expect(result).toEqual(expected);
      expect(calls).toBe(1);
    });

    it("addWorklog: created, tác giả accountId; thân đúng ba khoá (không author), không query; một request", async () => {
      const { result, calls, received } = await write(SITE);
      expect(result).toMatchObject({ kind: "created", worklog: { startedAt: "2026-12-11T02:00:00.000Z", author: { key: CONTRACT_CLOUD_ME.accountId, name: null }, timeSpentSeconds: 5400 } });
      if (result.kind === "created") expect(result.worklog.id).toMatch(/^\d+$/);
      if (result.kind === "created") expect(Object.keys(result.worklog).sort()).toEqual(["author", "id", "startedAt", "timeSpentSeconds"]);
      expect(calls).toBe(1);
      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({ issueKey: CONTRACT_LOG_KEY, query: "", body: { started: LOG_REQUEST.started, timeSpentSeconds: 5400 } });
      expect(Object.keys(received[0]?.body as object)).toEqual(["comment", "started", "timeSpentSeconds"]);
    });

    it("addWorklog: không tồn tại → not_found; email khác → unauthorized; mỗi lần một request", async () => {
      const a = await write(SITE, "SM-404");
      expect([a.result, a.calls]).toEqual([{ kind: "not_found" }, 1]);
      const b = await write(SITE, CONTRACT_LOG_KEY, WRONG_EMAIL);
      expect([b.result, b.calls]).toEqual([{ kind: "unauthorized" }, 1]);
    });

    it.each([
      [401, { kind: "unauthorized" }],
      [403, { kind: "forbidden", messages: [] }],
      [404, { kind: "not_found" }],
      [429, { kind: "http", status: 429, messages: [] }],
      [500, { kind: "http", status: 500, messages: [] }],
      [503, { kind: "http", status: 503, messages: [] }],
    ] as const)("addWorklog HTTP %i → %j, một request (không thử lại)", async (status, expected) => {
      const { result, calls } = await write({ status });
      expect(result).toEqual(expected);
      expect(calls).toBe(1);
    });

    it.each([302, 307])("chuyển hướng %i → redirect ở mọi phương thức, không đi theo", async (status) => {
      expect((await who({ redirect: status })).result).toEqual({ kind: "redirect", status });
      expect((await list({ redirect: status })).result).toEqual({ kind: "redirect", status, requests: 1 });
      expect((await read({ redirect: status })).result).toEqual({ kind: "redirect", status });
      expect((await write({ redirect: status })).result).toEqual({ kind: "redirect", status });
    });

    it("2xx không phải Jira → not_jira ở mọi phương thức", async () => {
      expect((await who({ notJira: true })).result).toEqual({ kind: "not_jira" });
      expect((await list({ notJira: true })).result).toEqual({ kind: "not_jira", requests: 1 });
      expect((await read({ notJira: true })).result).toEqual({ kind: "not_jira" });
      expect((await write({ notJira: true })).result).toEqual({ kind: "not_jira" });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable (whoAmI, listWorklogs), không ném`, async () => {
        expect((await who({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
        expect((await list({ unreachable: reason })).result).toMatchObject({ kind: "unreachable", reason });
      });
      it(`không tới được (${reason}) → unreachable (readIssue, addWorklog), không ném`, async () => {
        expect((await read({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
        expect((await write({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
      });
    }
  });
}

// ---- 204: readWorklog, updateWorklogStarted ----

/** Worklog của subject (204): thuộc `CONTRACT_LOG_KEY`, tác giả là chủ thông tin đăng nhập, 09:15 giờ VN ngày 11/12/2026, 1,5 giờ. */
export const CONTRACT_ENTRY = { id: "10042", started: "2026-12-11T09:15:00.000+0700", timeSpentSeconds: 5400, comment: "Sửa form\nđăng nhập" } as const;

/** `entry`: Jira có đúng worklog `CONTRACT_ENTRY` (`restricted`: giới hạn người xem). Còn lại áp cho cả đọc, sửa lẫn xoá worklog đó. */
export type JiraEntryContractScenario =
  | { readonly entry: { readonly restricted?: true } }
  | { readonly status: number; readonly errorMessages?: readonly string[] }
  | { readonly redirect: number }
  | { readonly notJira: true }
  | { readonly unreachable: JiraUnreachableReason };

export interface JiraEntryContractSubject {
  readonly gateway: JiraGateway;
  readonly baseUrl: JiraBaseUrl;
  readonly auth: JiraAuth;
  /** Thông tin đăng nhập cùng loại mà Jira không nhận. */
  readonly otherAuth: JiraAuth;
  /** Tác giả của `CONTRACT_ENTRY` như cổng trả về. */
  readonly author: { readonly key: string; readonly name: string | null };
  /** Số request đọc + sửa + xoá một worklog mà fake hay server cục bộ thật sự nhận. */
  calls(): number;
  received(): readonly { readonly issueKey: string; readonly worklogId: string; readonly body: unknown }[];
  close?(): Promise<void>;
}

export interface JiraEntryContractOptions {
  create(scenario: JiraEntryContractScenario): JiraEntryContractSubject | Promise<JiraEntryContractSubject>;
  readonly unreachable: readonly JiraUnreachableReason[];
  readonly timeoutMs?: number;
}

/**
 * Bộ hợp đồng `readWorklog`/`updateWorklogStarted` (204) và `deleteWorklog` (207) cho fake và adapter thật, cả Server lẫn Cloud: thân sửa đúng một khoá `started`, đúng
 * một request, không thử lại, kết quả không mang bí mật hay địa chỉ.
 */
export function runJiraEntryContract(name: string, options: JiraEntryContractOptions): void {
  const opts = { timeoutMs: options.timeoutMs ?? 10_000 };
  const NEXT = "2026-12-10T09:15:00.000+0700" as JiraWorklogStarted;
  async function run<T>(scenario: JiraEntryContractScenario, call: (s: JiraEntryContractSubject) => Promise<T>) {
    const s = await options.create(scenario);
    try {
      const result = await call(s);
      const text = JSON.stringify(result);
      for (const auth of [s.auth, s.otherAuth]) expect(text).not.toContain(typeof auth === "string" ? auth : auth.apiToken);
      for (const secret of [s.baseUrl, new URL(s.baseUrl).hostname]) expect(text).not.toContain(secret);
      return { result, calls: s.calls(), received: s.received(), author: s.author };
    } finally {
      await s.close?.();
    }
  }
  type Target = { readonly key?: string; readonly id?: string; readonly other?: true };
  const read = (scenario: JiraEntryContractScenario, p: Target = {}) =>
    run<JiraWorklogEntryRead>(scenario, (s) => s.gateway.readWorklog(s.baseUrl, p.other ? s.otherAuth : s.auth, p.key ?? CONTRACT_LOG_KEY, p.id ?? CONTRACT_ENTRY.id, opts));
  const update = (scenario: JiraEntryContractScenario, p: Target = {}) =>
    run<JiraWorklogUpdate>(scenario, (s) => s.gateway.updateWorklogStarted(s.baseUrl, p.other ? s.otherAuth : s.auth, p.key ?? CONTRACT_LOG_KEY, p.id ?? CONTRACT_ENTRY.id, NEXT, opts));
  const worklog = (startedAt: string, author: JiraEntryContractSubject["author"]) => ({
    id: CONTRACT_ENTRY.id,
    issueKey: CONTRACT_LOG_KEY,
    issueSummary: null,
    author,
    startedAt,
    timeSpentSeconds: CONTRACT_ENTRY.timeSpentSeconds,
    comment: CONTRACT_ENTRY.comment,
  });

  describe(`JiraGateway.readWorklog contract: ${name}`, () => {
    it("có worklog → ok đủ trường, đúng một request; giới hạn người xem → restricted", async () => {
      const { result, calls, author } = await read({ entry: {} });
      expect(result).toEqual({ kind: "ok", worklog: worklog("2026-12-11T02:15:00.000Z", author), restricted: false, richComment: false });
      expect(calls).toBe(1);
      expect((await read({ entry: { restricted: true } })).result).toMatchObject({ kind: "ok", restricted: true });
    });

    it("worklog hay ticket không có → not_found; thông tin đăng nhập khác → unauthorized", async () => {
      expect((await read({ entry: {} }, { id: "999" })).result).toEqual({ kind: "not_found" });
      expect((await read({ entry: {} }, { key: "SM-404" })).result).toEqual({ kind: "not_found" });
      expect((await read({ entry: {} }, { other: true })).result).toEqual({ kind: "unauthorized" });
    });

    it.each([
      [401, { kind: "unauthorized" }],
      [403, { kind: "forbidden" }],
      [404, { kind: "not_found" }],
      [500, { kind: "http", status: 500 }],
    ] as const)("HTTP %i → %j, một request (không thử lại)", async (status, expected) => {
      const { result, calls } = await read({ status });
      expect([result, calls]).toEqual([expected, 1]);
    });

    it("chuyển hướng → redirect, không đi theo; 2xx không phải Jira → not_jira", async () => {
      const { result, calls } = await read({ redirect: 302 });
      expect([result, calls]).toEqual([{ kind: "redirect", status: 302 }, 1]);
      expect((await read({ notJira: true })).result).toEqual({ kind: "not_jira" });
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        expect((await read({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
      });
    }
  });

  describe(`JiraGateway.updateWorklogStarted contract: ${name}`, () => {
    it("sửa được → updated với worklog sau khi sửa, giờ và mô tả giữ nguyên; thân đúng một khoá started; một request", async () => {
      const { result, calls, received, author } = await update({ entry: {} });
      expect(result).toEqual({ kind: "updated", worklog: worklog("2026-12-10T02:15:00.000Z", author) });
      expect(calls).toBe(1);
      expect(received).toEqual([{ issueKey: CONTRACT_LOG_KEY, worklogId: CONTRACT_ENTRY.id, body: { started: NEXT } }]);
    });

    it("sửa rồi đọc lại → thấy ngày mới; gửi lại lần nữa cho cùng kết quả", async () => {
      const { result } = await run({ entry: {} }, async (s) => {
        const go = () => s.gateway.updateWorklogStarted(s.baseUrl, s.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, NEXT, opts);
        const first = await go();
        const second = await go();
        return { same: JSON.stringify(first) === JSON.stringify(second), read: await s.gateway.readWorklog(s.baseUrl, s.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts) };
      });
      expect(result).toMatchObject({ same: true, read: { kind: "ok", worklog: { startedAt: "2026-12-10T02:15:00.000Z" } } });
    });

    it("worklog không có → not_found; thông tin đăng nhập khác → unauthorized", async () => {
      expect((await update({ entry: {} }, { id: "999" })).result).toEqual({ kind: "not_found" });
      expect((await update({ entry: {} }, { other: true })).result).toEqual({ kind: "unauthorized" });
    });

    it.each([
      [{ status: 400, errorMessages: ["Kỳ\u0000 này đã khoá"] }, { kind: "rejected", status: 400, messages: ["Kỳ này đã khoá"] }],
      [{ status: 401 }, { kind: "unauthorized" }],
      [{ status: 403, errorMessages: ["Không có quyền sửa"] }, { kind: "forbidden", messages: ["Không có quyền sửa"] }],
      [{ status: 404 }, { kind: "not_found" }],
      [{ status: 409 }, { kind: "http", status: 409, messages: [] }],
      [{ status: 503 }, { kind: "http", status: 503, messages: [] }],
      [{ redirect: 307 }, { kind: "redirect", status: 307 }],
      [{ notJira: true }, { kind: "not_jira" }],
    ] as const)("%j → %j, một request (không thử lại)", async (scenario, expected) => {
      const { result, calls } = await update(scenario);
      expect([result, calls]).toEqual([expected, 1]);
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        expect((await update({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
      });
    }

    it("khoá ticket hay id worklog sai dạng → ném, không gửi request", async () => {
      const { result, calls } = await run({ entry: {} }, async (s) => {
        const threw = [];
        for (const [key, id] of [["../x", "1"], [CONTRACT_LOG_KEY, "1/../2"], [CONTRACT_LOG_KEY, ""]] as const) {
          for (const call of [() => s.gateway.readWorklog(s.baseUrl, s.auth, key, id, opts), () => s.gateway.updateWorklogStarted(s.baseUrl, s.auth, key, id, NEXT, opts)]) {
            threw.push(await call().then(() => false, () => true));
          }
        }
        return threw;
      });
      expect(result).toEqual([true, true, true, true, true, true]);
      expect(calls).toBe(0);
    });
  });

  describe(`JiraGateway.deleteWorklog contract: ${name}`, () => {
    const remove = (scenario: JiraEntryContractScenario, p: Target = {}) =>
      run<JiraWorklogDelete>(scenario, (s) => s.gateway.deleteWorklog(s.baseUrl, p.other ? s.otherAuth : s.auth, p.key ?? CONTRACT_LOG_KEY, p.id ?? CONTRACT_ENTRY.id, opts));

    it("xoá được → deleted, một request; đọc lại và xoá lại → not_found", async () => {
      expect(await remove({ entry: {} })).toMatchObject({ result: { kind: "deleted" }, calls: 1 });
      const { result } = await run({ entry: {} }, async (s) => {
        const args = [s.baseUrl, s.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts] as const;
        return [await s.gateway.deleteWorklog(...args), await s.gateway.readWorklog(...args), await s.gateway.deleteWorklog(...args)].map((r) => r.kind);
      });
      expect(result).toEqual(["deleted", "not_found", "not_found"]);
    });

    it("worklog không có → not_found; thông tin đăng nhập khác → unauthorized", async () => {
      expect((await remove({ entry: {} }, { id: "999" })).result).toEqual({ kind: "not_found" });
      expect((await remove({ entry: {} }, { other: true })).result).toEqual({ kind: "unauthorized" });
    });

    it.each([
      [{ status: 400, errorMessages: ["Kỳ\u0000 này đã khoá"] }, { kind: "rejected", status: 400, messages: ["Kỳ này đã khoá"] }],
      [{ status: 401 }, { kind: "unauthorized" }],
      [{ status: 403, errorMessages: ["Không có quyền xoá"] }, { kind: "forbidden", messages: ["Không có quyền xoá"] }],
      [{ status: 404 }, { kind: "not_found" }],
      [{ status: 503 }, { kind: "http", status: 503, messages: [] }],
      [{ redirect: 307 }, { kind: "redirect", status: 307 }],
      [{ notJira: true }, { kind: "not_jira" }],
    ] as const)("%j → %j, một request (không thử lại)", async (scenario, expected) => {
      const { result, calls } = await remove(scenario);
      expect([result, calls]).toEqual([expected, 1]);
    });

    for (const reason of options.unreachable) {
      it(`không tới được (${reason}) → unreachable, không ném`, async () => {
        expect((await remove({ unreachable: reason })).result).toEqual({ kind: "unreachable", reason });
      });
    }

    it("khoá ticket hay id worklog sai dạng → ném, không gửi request", async () => {
      const { result, calls } = await run({ entry: {} }, async (s) => {
        const threw = [];
        for (const [key, id] of [["../x", "1"], [CONTRACT_LOG_KEY, "1/../2"], [CONTRACT_LOG_KEY, ""]] as const) threw.push(await s.gateway.deleteWorklog(s.baseUrl, s.auth, key, id, opts).then(() => false, () => true));
        return threw;
      });
      expect([result, calls]).toEqual([[true, true, true], 0]);
    });
  });
}
