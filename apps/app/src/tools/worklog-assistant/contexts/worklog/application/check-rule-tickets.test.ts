import { describe, expect, it } from "vitest";
import type { JiraApiToken, JiraAuth, JiraBaseUrl, JiraCallOptions, JiraCloudAuth, JiraEmail, JiraGateway, JiraIssueRead, JiraPat } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway, type FakeJiraIssueReadScript } from "../../../test-harness/fake-jira-gateway.ts";
import type { DraftRuleRow, DraftRuleSet } from "../domain/worklog-draft.ts";
import { CheckRuleTickets, type CheckRuleTicketsDeps } from "./check-rule-tickets.ts";
import type { JiraCredential, JiraCredentialResult } from "./jira-credentials.ts";

const MAI = 7;
const SET_ID = 11;
const URL_A = "https://jira.e2e.test" as JiraBaseUrl;
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const PAT_MAI = T_MAI as JiraPat;
const CLOUD: JiraCloudAuth = { flavor: "cloud", email: "mai@example.test" as JiraEmail, apiToken: "e2e-cloud-mai-0123456789abcdefWXYZ" as JiraApiToken };

const row = (p: Partial<DraftRuleRow> & { project: string }): DraftRuleRow => ({
  kind: "B",
  defaultLogTicket: null,
  workTypeTickets: [],
  signals: { jiraPrefixes: [], repos: [], keywords: [] },
  referencePatterns: [],
  ...p,
});

/** RULES_T của spec 093b: khoá khác nhau SMLOG-1, SMLOG-2, ADM-7. */
const RULES_T: DraftRuleSet = {
  ruleSetId: SET_ID,
  version: 1,
  instruction: "",
  rows: [
    row({
      project: "Sao Mai",
      defaultLogTicket: "SMLOG-1",
      workTypeTickets: [
        { workType: "họp", ticket: "SMLOG-2" },
        { workType: "review", ticket: "SMLOG-1" },
      ],
      signals: { jiraPrefixes: ["SM"], repos: [], keywords: [] },
      referencePatterns: ["sao-mai/{tên}#{số}"],
    }),
    row({ project: "Core API", kind: "A", workTypeTickets: [{ workType: "họp", ticket: "SMLOG-2" }], signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] }),
    row({ project: "Nội bộ", defaultLogTicket: "ADM-7", referencePatterns: ["ADM-{số}"] }),
  ],
};
const NO_TICKETS: DraftRuleSet = { ...RULES_T, rows: [row({ project: "Core API", kind: "A", signals: { jiraPrefixes: ["CORE"], repos: [], keywords: [] }, referencePatterns: ["CORE-{số}"] })] };

const credentialOf = (token: JiraAuth): JiraCredential =>
  ({ ok: true, userId: MAI, baseUrl: URL_A, token, flavor: typeof token === "string" ? "server" : "cloud", link: { jiraKey: "mai.k", jiraName: "mai.jira", linkedAt: "2026-12-01T00:00:00.000Z" }, patRef: "sealed-ref" }) as JiraCredential;

interface SetupOptions {
  readonly ruleSet?: DraftRuleSet | null;
  readonly credential?: JiraCredentialResult;
  readonly gateway?: Pick<JiraGateway, "readIssue">;
  readonly deadlineMs?: number;
}

/** Use case với reader giả (chỉ bộ của mai), credentials giả (ghi lại lời gọi), `FakeJiraGateway` (SMLOG-1, SMLOG-2 tồn tại với token của mai). */
function setup(o: SetupOptions = {}) {
  const fake = new FakeJiraGateway();
  fake.setMyself(T_MAI, { user: { key: "mai.k", name: "mai.jira" } });
  fake.addIssues(T_MAI, [{ key: "SMLOG-1", summary: "Sao Mai — bí mật dự án" }, { key: "SMLOG-2", summary: "Họp" }]);
  const calls = { of: [] as Array<[number, number, number]>, forUser: 0, reported: [] as JiraCredential[], uow: 0 };
  const lines: string[] = [];
  const credential = o.credential ?? credentialOf(PAT_MAI);
  const deps: CheckRuleTicketsDeps = {
    ruleSets: {
      of: (userId, ruleSetId, version) => {
        calls.of.push([userId, ruleSetId, version]);
        const r = o.ruleSet === undefined ? RULES_T : o.ruleSet;
        return userId === MAI && ruleSetId === SET_ID && version === 1 ? r : null;
      },
    },
    credentials: {
      forUser: (userId) => {
        calls.forUser += 1;
        expect(userId).toBe(MAI);
        return credential;
      },
      reportUnauthorized: (c) => {
        calls.reported.push(c);
      },
    },
    gateway: o.gateway ?? fake,
    unitOfWork: {
      run: (fn) => {
        calls.uow += 1;
        return fn();
      },
    },
    log: (l) => lines.push(l),
    elapsedMs: () => 0,
    ...(o.deadlineMs !== undefined ? { deadlineMs: o.deadlineMs } : {}),
  };
  return { use: new CheckRuleTickets(deps), fake, calls, lines, reads: () => fake.stats().issueReads };
}

const tickets = (...pairs: Array<[string, string]>) => pairs.map(([key, status]) => ({ key, status }));
const LINE = (read: number, ok: number, notFound: number, forbidden: number, result: string, tickets = 3, skipped = 0) =>
  `[jira] RULE_TICKET_CHECK by=${MAI} tickets=${tickets} read=${read} ok=${ok} notFound=${notFound} forbidden=${forbidden} skipped=${skipped} result=${result} ms=0`;

describe("093b CheckRuleTickets (D-4)", () => {
  it("bộ/phiên bản không có hoặc của người khác → not_found: đọc trong UnitOfWork, không đọc credentials, không gọi Jira, không log", async () => {
    const s = setup();
    expect(await s.use.check(MAI, SET_ID, 2)).toEqual({ ok: false, error: "not_found" });
    expect(await s.use.check(8, SET_ID, 1)).toEqual({ ok: false, error: "not_found" });
    expect(await s.use.check(MAI, 99, 1)).toEqual({ ok: false, error: "not_found" });
    expect(s.calls.of).toEqual([
      [MAI, SET_ID, 2],
      [8, SET_ID, 1],
      [MAI, 99, 1],
    ]);
    expect(s.calls.uow).toBe(3);
    expect([s.calls.forUser, s.reads(), s.lines.length]).toEqual([0, 0, 0]);
  });

  it("AC-4 bộ không có ticket nào (mẫu, tiền tố không phải ticket) → ok, tickets [], stopped null; không đọc credentials, không gọi Jira, không log", async () => {
    const s = setup({ ruleSet: NO_TICKETS, credential: { ok: false, reason: "not_connected" } });
    expect(await s.use.check(MAI, SET_ID, 1)).toEqual({ ok: true, check: { ruleSetId: SET_ID, version: 1, tickets: [], stopped: null } });
    expect([s.calls.forUser, s.reads(), s.lines.length]).toEqual([0, 0, 0]);
  });

  it.each(["jira_url_not_set", "not_connected", "needs_reentry"] as const)("AC-5 credentials %s → lỗi đó, không gọi Jira, không log", async (reason) => {
    const s = setup({ credential: { ok: false, reason } });
    expect(await s.use.check(MAI, SET_ID, 1)).toEqual({ ok: false, error: reason });
    expect([s.calls.forUser, s.reads(), s.lines.length]).toEqual([1, 0, 0]);
  });

  it("AC-1/AC-2/AC-3 đọc tuần tự mỗi khoá khác nhau một lần theo thứ tự bảng; 404 → not_found; một dòng log chỉ số đếm", async () => {
    const s = setup();
    const r = await s.use.check(MAI, SET_ID, 1);
    expect(r).toEqual({ ok: true, check: { ruleSetId: SET_ID, version: 1, tickets: tickets(["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "not_found"]), stopped: null } });
    expect(s.reads()).toBe(3);
    expect(s.lines).toEqual([LINE(3, 2, 1, 0, "ok")]);
    expect(s.calls.reported).toEqual([]);
  });

  it("AC-7 403 của một ticket → forbidden, đọc tiếp, không đánh dấu cần nhập lại", async () => {
    const s = setup();
    s.fake.setIssueRead(T_MAI, { key: "SMLOG-2", status: 403 });
    expect(await s.use.check(MAI, SET_ID, 1)).toMatchObject({ ok: true, check: { tickets: tickets(["SMLOG-1", "ok"], ["SMLOG-2", "forbidden"], ["ADM-7", "not_found"]), stopped: null } });
    expect(s.reads()).toBe(3);
    expect(s.calls.reported).toEqual([]);
    expect(s.lines).toEqual([LINE(3, 1, 1, 1, "ok")]);
  });

  it("AC-6 401 ở lần đọc đầu → reportUnauthorized(credential) rồi needs_reentry; bỏ kết quả một phần; dừng ngay", async () => {
    const s = setup();
    s.fake.setIssueRead(T_MAI, { key: "SMLOG-1", status: 401 });
    expect(await s.use.check(MAI, SET_ID, 1)).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.reads()).toBe(1);
    expect(s.calls.reported).toHaveLength(1);
    expect(s.calls.reported[0]?.userId).toBe(MAI);
    expect(s.lines).toEqual([LINE(1, 0, 0, 0, "unauthorized")]);
  });

  it.each<[string, Omit<FakeJiraIssueReadScript, "key">, unknown, string]>([
    ["unreachable timeout", { unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }, "unreachable"],
    ["unreachable refused", { unreachable: "refused" }, { kind: "unreachable", reason: "refused" }, "unreachable"],
    ["status 502", { status: 502 }, { kind: "http", status: 502 }, "http"],
    ["redirect 302", { redirect: 302 }, { kind: "redirect" }, "redirect"],
    ["notJira", { notJira: true }, { kind: "not_jira" }, "not_jira"],
  ])("AC-8 %s ở ticket thứ hai → dừng; ticket đó và sau unchecked; stopped; không 404 nào", async (_name, script, stopped, result) => {
    const s = setup();
    s.fake.setIssueRead(T_MAI, { key: "SMLOG-2", ...script } as FakeJiraIssueReadScript);
    expect(await s.use.check(MAI, SET_ID, 1)).toEqual({ ok: true, check: { ruleSetId: SET_ID, version: 1, tickets: tickets(["SMLOG-1", "ok"], ["SMLOG-2", "unchecked"], ["ADM-7", "unchecked"]), stopped } });
    expect(s.reads()).toBe(2);
    expect(s.calls.reported).toEqual([]);
    expect(s.lines).toEqual([LINE(2, 1, 0, 0, result)]);
  });

  it("AC-9 53 khoá → đọc 50 đầu, 3 cuối skipped (không đọc)", async () => {
    const T = (n: number) => `T-${n}`;
    const big = (project: string, first: number, n: number) =>
      row({ project, defaultLogTicket: T(first), workTypeTickets: Array.from({ length: n }, (_, j) => ({ workType: `việc ${j + 1}`, ticket: T(first + 1 + j) })) });
    const s = setup({ ruleSet: { ...RULES_T, rows: [big("A", 1, 20), big("B", 22, 20), big("C", 43, 10)] } });
    s.fake.addIssues(T_MAI, Array.from({ length: 53 }, (_, i) => ({ key: T(i + 1) })));
    const r = await s.use.check(MAI, SET_ID, 1);
    expect(r).toEqual({ ok: true, check: { ruleSetId: SET_ID, version: 1, tickets: Array.from({ length: 53 }, (_, i) => ({ key: T(i + 1), status: i < 50 ? "ok" : "skipped" })), stopped: null } });
    expect(s.reads()).toBe(50);
    expect(s.lines).toEqual([LINE(50, 50, 0, 0, "ok", 53, 3)]);
  });
});

/** Cổng giả mà mỗi `readIssue` chờ tới khi `signal` huỷ rồi trả `unreachable timeout` (như adapter). Đếm số lần gọi. */
function hangingGateway(okFirst = 0) {
  const keys: string[] = [];
  const gateway: Pick<JiraGateway, "readIssue"> = {
    readIssue: (_b, _a, key, opts: JiraCallOptions) => {
      keys.push(key);
      if (keys.length <= okFirst) return Promise.resolve({ kind: "ok", key, summary: null });
      return new Promise<JiraIssueRead>((resolve) => {
        const done = () => resolve({ kind: "unreachable", reason: "timeout" });
        if (opts.signal?.aborted) done();
        else opts.signal?.addEventListener("abort", done, { once: true });
      });
    },
  };
  return { gateway, keys };
}

describe("093b CheckRuleTickets hạn tổng, huỷ, ngoại lệ (AC-10)", () => {
  it("hết hạn tổng khi đang đọc ticket đầu → ticket đó và các ticket sau unchecked, stopped unreachable timeout; không ném, không gọi tiếp", async () => {
    const h = hangingGateway();
    const s = setup({ gateway: h.gateway, deadlineMs: 20 });
    expect(await s.use.check(MAI, SET_ID, 1)).toEqual({
      ok: true,
      check: { ruleSetId: SET_ID, version: 1, tickets: tickets(["SMLOG-1", "unchecked"], ["SMLOG-2", "unchecked"], ["ADM-7", "unchecked"]), stopped: { kind: "unreachable", reason: "timeout" } },
    });
    expect(h.keys).toEqual(["SMLOG-1"]);
    expect(s.lines).toEqual([LINE(1, 0, 0, 0, "unreachable")]);
  });

  it("signal của request huỷ giữa chừng → dừng, không gọi readIssue cho ticket sau", async () => {
    const h = hangingGateway(1);
    const s = setup({ gateway: h.gateway });
    const ac = new AbortController();
    const p = s.use.check(MAI, SET_ID, 1, { signal: ac.signal });
    await new Promise((r) => setTimeout(r, 5));
    expect(h.keys).toEqual(["SMLOG-1", "SMLOG-2"]);
    ac.abort();
    expect(await p).toMatchObject({ ok: true, check: { tickets: tickets(["SMLOG-1", "ok"], ["SMLOG-2", "unchecked"], ["ADM-7", "unchecked"]), stopped: { kind: "unreachable", reason: "timeout" } } });
    expect(h.keys).toEqual(["SMLOG-1", "SMLOG-2"]);
  });

  it("signal đã huỷ trước khi bắt đầu → không gọi Jira lần nào; mọi ticket unchecked", async () => {
    const s = setup();
    const ac = new AbortController();
    ac.abort();
    expect(await s.use.check(MAI, SET_ID, 1, { signal: ac.signal })).toMatchObject({ ok: true, check: { tickets: tickets(["SMLOG-1", "unchecked"], ["SMLOG-2", "unchecked"], ["ADM-7", "unchecked"]), stopped: { kind: "unreachable", reason: "timeout" } } });
    expect(s.reads()).toBe(0);
    expect(s.lines).toEqual([]); // D-7: chỉ ghi khi có ít nhất một lần đọc
  });

  it("cổng ném (thông điệp chứa token, địa chỉ) → unreachable network; thông điệp không xuất hiện trong kết quả hay log", async () => {
    const gateway: Pick<JiraGateway, "readIssue"> = { readIssue: () => Promise.reject(new Error(`boom ${T_MAI} ${URL_A}`)) };
    const s = setup({ gateway });
    const r = await s.use.check(MAI, SET_ID, 1);
    expect(r).toMatchObject({ ok: true, check: { stopped: { kind: "unreachable", reason: "network" } } });
    const text = JSON.stringify(r) + s.lines.join("\n");
    for (const x of [T_MAI, URL_A, "jira.e2e.test", "boom"]) expect(text).not.toContain(x);
    expect(s.lines).toEqual([LINE(1, 0, 0, 0, "unreachable")]);
  });
});

describe("093b CheckRuleTickets Jira Cloud, không lộ dữ liệu (AC-14, AC-15)", () => {
  it("AC-14 truyền nguyên credential.token (JiraCloudAuth) và baseUrl cho readIssue, mỗi lần một hạn 10 giây", async () => {
    const seen: Array<{ baseUrl: JiraBaseUrl; auth: JiraAuth; key: string; timeoutMs: number }> = [];
    const gateway: Pick<JiraGateway, "readIssue"> = {
      readIssue: async (baseUrl, auth, key, opts) => {
        seen.push({ baseUrl, auth, key, timeoutMs: opts.timeoutMs });
        return key === "ADM-7" ? { kind: "not_found" } : { kind: "ok", key, summary: "x" };
      },
    };
    const s = setup({ gateway, credential: credentialOf(CLOUD) });
    expect(await s.use.check(MAI, SET_ID, 1)).toMatchObject({ ok: true, check: { tickets: tickets(["SMLOG-1", "ok"], ["SMLOG-2", "ok"], ["ADM-7", "not_found"]) } });
    expect(seen.map((x) => x.key)).toEqual(["SMLOG-1", "SMLOG-2", "ADM-7"]);
    for (const x of seen) {
      expect(x.auth).toBe(CLOUD);
      expect(x.baseUrl).toBe(URL_A);
      expect(x.timeoutMs).toBe(10_000);
    }
  });

  it("AC-15 kết quả chỉ có ruleSetId, version, tickets[{ key, status }], stopped; không summary (dù Jira giả trả), token, email, URL; log không có khoá, dự án, ruleSetId", async () => {
    const s = setup({ credential: credentialOf(PAT_MAI) });
    const r = await s.use.check(MAI, SET_ID, 1);
    if (!r.ok) throw new Error("expected ok");
    expect(Object.keys(r.check)).toEqual(["ruleSetId", "version", "tickets", "stopped"]);
    for (const t of r.check.tickets) expect(Object.keys(t)).toEqual(["key", "status"]);
    const text = JSON.stringify(r);
    for (const x of ["bí mật", "Họp", T_MAI, "mai.k", URL_A, "summary"]) expect(text).not.toContain(x);
    expect(s.lines).toHaveLength(1);
    const line = s.lines[0] ?? "";
    for (const x of ["SMLOG", "ADM", "Sao Mai", "Nội bộ", String(SET_ID), T_MAI, URL_A, "jira.e2e.test"]) expect(line).not.toContain(x);
    expect(line.replace(/=[^ ]+/g, "=<v>")).toBe("[jira] RULE_TICKET_CHECK by=<v> tickets=<v> read=<v> ok=<v> notFound=<v> forbidden=<v> skipped=<v> result=<v> ms=<v>");
  });
});
