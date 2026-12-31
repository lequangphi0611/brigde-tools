import { describe, expect, it } from "vitest";
import type { JiraApiToken, JiraAuth, JiraBaseUrl, JiraCloudAuth, JiraEmail, JiraGateway, JiraIssueRead, JiraPat } from "../../../shared/ports/jira-gateway.port.ts";
import { FakeJiraGateway, type FakeJiraIssueReadScript } from "../../../test-harness/fake-jira-gateway.ts";
import type { JiraCredential, JiraCredentialResult } from "./jira-credentials.ts";
import { ReadTicketTitles } from "./read-ticket-titles.ts";

const MAI = 7;
const URL_A = "https://jira.e2e.test" as JiraBaseUrl;
const T_MAI = "e2e-pat-mai-0123456789abcdefWXYZ";
const CLOUD: JiraCloudAuth = { flavor: "cloud", email: "mai@example.test" as JiraEmail, apiToken: "e2e-cloud-mai-0123456789abcdefWXYZ" as JiraApiToken };

const credentialOf = (token: JiraAuth): JiraCredential =>
  ({ ok: true, userId: MAI, baseUrl: URL_A, token, flavor: typeof token === "string" ? "server" : "cloud", link: { jiraKey: "mai.k", jiraName: "mai.jira", linkedAt: "2026-12-01T00:00:00.000Z" }, patRef: "sealed-ref" }) as JiraCredential;

interface SetupOptions {
  readonly credential?: JiraCredentialResult;
  readonly gateway?: Pick<JiraGateway, "readIssue">;
  readonly deadlineMs?: number;
}

/** SM-1, SM-2 tồn tại với token của mai; mọi khoá khác là 404. */
function setup(o: SetupOptions = {}) {
  const fake = new FakeJiraGateway();
  fake.setMyself(T_MAI, { user: { key: "mai.k", name: "mai.jira" } });
  fake.addIssues(T_MAI, [{ key: "SM-1", summary: "Sửa form đăng nhập" }, { key: "SM-2", summary: "Họp tuần" }]);
  const events: string[] = [];
  const lines: string[] = [];
  const reported: JiraCredential[] = [];
  let forUser = 0;
  const use = new ReadTicketTitles({
    credentials: {
      forUser: (userId) => {
        forUser += 1;
        expect(userId).toBe(MAI);
        return o.credential ?? credentialOf(T_MAI as JiraPat);
      },
      reportUnauthorized: (c) => {
        reported.push(c);
        events.push("reported");
      },
    },
    gateway: o.gateway ?? fake,
    log: (l) => {
      lines.push(l);
      events.push("log");
    },
    elapsedMs: () => 0,
    ...(o.deadlineMs !== undefined ? { deadlineMs: o.deadlineMs } : {}),
  });
  return { use, fake, lines, reported, events, forUser: () => forUser, reads: () => fake.stats().issueReads };
}

const LINE = (tickets: number, read: number, ok: number, notFound: number, forbidden: number, result: string) =>
  `[jira] TICKET_TITLES by=${MAI} tickets=${tickets} read=${read} ok=${ok} notFound=${notFound} forbidden=${forbidden} result=${result} ms=0`;
const unchecked = (key: string) => ({ key, status: "unchecked", summary: null });

describe("201 ReadTicketTitles", () => {
  it("AC-1 trả title theo đúng thứ tự hỏi, mỗi ticket đọc một lần; một dòng log chỉ số đếm", async () => {
    const s = setup();
    expect(await s.use.read(MAI, ["SM-2", "SM-1"])).toEqual({
      ok: true,
      titles: { tickets: [{ key: "SM-2", status: "ok", summary: "Họp tuần" }, { key: "SM-1", status: "ok", summary: "Sửa form đăng nhập" }], stopped: null },
    });
    expect(s.reads()).toBe(2);
    expect(s.lines).toEqual([LINE(2, 2, 2, 0, 0, "ok")]);
  });

  it("AC-4 404 và 403 là kết quả của ticket đó, đọc tiếp ticket sau, không đánh dấu cần nhập lại", async () => {
    const s = setup();
    s.fake.setIssueRead(T_MAI, { key: "SM-1", status: 403 });
    expect(await s.use.read(MAI, ["XX-9", "SM-1", "SM-2"])).toEqual({
      ok: true,
      titles: {
        tickets: [{ key: "XX-9", status: "not_found", summary: null }, { key: "SM-1", status: "forbidden", summary: null }, { key: "SM-2", status: "ok", summary: "Họp tuần" }],
        stopped: null,
      },
    });
    expect(s.reported).toEqual([]);
    expect(s.lines).toEqual([LINE(3, 3, 1, 1, 1, "ok")]);
  });

  it("Jira không trả title đúng dạng → ok với summary null", async () => {
    const s = setup();
    s.fake.addIssues(T_MAI, [{ key: "SM-3" }]);
    expect(await s.use.read(MAI, ["SM-3"])).toEqual({ ok: true, titles: { tickets: [{ key: "SM-3", status: "ok", summary: null }], stopped: null } });
  });

  it.each<[string, Omit<FakeJiraIssueReadScript, "key">, unknown, string]>([
    ["unreachable", { unreachable: "timeout" }, { kind: "unreachable", reason: "timeout" }, "unreachable"],
    ["http 502", { status: 502 }, { kind: "http", status: 502 }, "http"],
    ["redirect (không kèm mã)", { redirect: 302 }, { kind: "redirect" }, "redirect"],
    ["not_jira", { notJira: true }, { kind: "not_jira" }, "not_jira"],
  ])("AC-5 %s giữa chừng → giữ title đã đọc, phần còn lại unchecked, không gọi tiếp", async (_name, script, stopped, result) => {
    const s = setup();
    s.fake.setIssueRead(T_MAI, { key: "XX-9", ...script } as FakeJiraIssueReadScript);
    expect(await s.use.read(MAI, ["SM-1", "XX-9", "SM-2"])).toEqual({
      ok: true,
      titles: { tickets: [{ key: "SM-1", status: "ok", summary: "Sửa form đăng nhập" }, unchecked("XX-9"), unchecked("SM-2")], stopped },
    });
    expect(s.reads()).toBe(2);
    expect(s.lines).toEqual([LINE(3, 2, 1, 0, 0, result)]);
  });

  it.each(["jira_url_not_set", "not_connected", "needs_reentry"] as const)("AC-6 %s → lỗi đó, không gọi Jira, không log", async (reason) => {
    const s = setup({ credential: { ok: false, reason } });
    expect(await s.use.read(MAI, ["SM-1"])).toEqual({ ok: false, error: reason });
    expect([s.reads(), s.lines.length]).toEqual([0, 0]);
  });

  it("AC-6 401 → reportUnauthorized trước dòng log, needs_reentry, bỏ phần đã đọc, dừng ngay", async () => {
    const s = setup();
    s.fake.setIssueRead(T_MAI, { key: "SM-2", status: 401 });
    expect(await s.use.read(MAI, ["SM-1", "SM-2", "XX-9"])).toEqual({ ok: false, error: "needs_reentry" });
    expect(s.reads()).toBe(2);
    expect(s.reported).toHaveLength(1);
    expect(s.events).toEqual(["reported", "log"]);
    expect(s.lines).toEqual([LINE(3, 2, 1, 0, 0, "unauthorized")]);
  });

  it("khoá sai → invalid_input trước khi đọc credentials", async () => {
    const s = setup();
    for (const keys of [[], ["sm-1"], ["SM-1", "SM-1"], Array.from({ length: 31 }, (_, i) => `T-${i + 1}`)]) {
      expect(await s.use.read(MAI, keys)).toEqual({ ok: false, error: "invalid_input" });
    }
    expect([s.forUser(), s.reads(), s.lines.length]).toEqual([0, 0, 0]);
  });

  it("tuần tự: không bao giờ có hai request cùng lúc; truyền nguyên credential (Cloud) và hạn 10 giây mỗi lần", async () => {
    let running = 0;
    let peak = 0;
    const seen: Array<{ baseUrl: JiraBaseUrl; auth: JiraAuth; key: string; timeoutMs: number }> = [];
    const gateway: Pick<JiraGateway, "readIssue"> = {
      readIssue: async (baseUrl, auth, key, opts) => {
        running += 1;
        peak = Math.max(peak, running);
        seen.push({ baseUrl, auth, key, timeoutMs: opts.timeoutMs });
        await Promise.resolve();
        running -= 1;
        return { kind: "ok", key, summary: key };
      },
    };
    const s = setup({ gateway, credential: credentialOf(CLOUD) });
    expect(await s.use.read(MAI, ["A-1", "A-2", "A-3"])).toMatchObject({ ok: true });
    expect(peak).toBe(1);
    expect(seen).toEqual(["A-1", "A-2", "A-3"].map((key) => ({ baseUrl: URL_A, auth: CLOUD, key, timeoutMs: 10_000 })));
  });

  /** Cổng trả `ok` cho khoá đầu rồi treo tới khi `signal` huỷ. */
  const hanging = () => {
    const keys: string[] = [];
    let onHang: () => void = () => {};
    const hung = new Promise<void>((r) => (onHang = r));
    const gateway: Pick<JiraGateway, "readIssue"> = {
      readIssue: (_b, _a, key, opts) => {
        keys.push(key);
        if (keys.length === 1) return Promise.resolve({ kind: "ok", key, summary: "đầu" });
        onHang();
        return new Promise<JiraIssueRead>((resolve) => opts.signal?.addEventListener("abort", () => resolve({ kind: "unreachable", reason: "timeout" }), { once: true }));
      },
    };
    return { gateway, keys, hung };
  };
  const PARTIAL = { ok: true, titles: { tickets: [{ key: "A-1", status: "ok", summary: "đầu" }, unchecked("A-2"), unchecked("A-3")], stopped: { kind: "unreachable", reason: "timeout" } } };

  it("AC-5 hết hạn tổng → giữ phần đã đọc, không gọi tiếp", async () => {
    const h = hanging();
    expect(await setup({ gateway: h.gateway, deadlineMs: 20 }).use.read(MAI, ["A-1", "A-2", "A-3"])).toEqual(PARTIAL);
    expect(h.keys).toEqual(["A-1", "A-2"]);
  });

  it("trang bỏ request (signal) → dừng, không gọi Jira cho ticket sau; đã huỷ từ đầu → không gọi, không log", async () => {
    const h = hanging();
    const ac = new AbortController();
    const p = setup({ gateway: h.gateway }).use.read(MAI, ["A-1", "A-2", "A-3"], { signal: ac.signal });
    await h.hung;
    ac.abort();
    expect(await p).toEqual(PARTIAL);
    expect(h.keys).toEqual(["A-1", "A-2"]);

    const s = setup();
    expect(await s.use.read(MAI, ["SM-1"], { signal: AbortSignal.abort() })).toMatchObject({ ok: true, titles: { tickets: [unchecked("SM-1")] } });
    expect([s.reads(), s.lines.length]).toEqual([0, 0]);
  });

  it("AC-8 cổng ném (message có token, địa chỉ) → unreachable network; log không có khoá, title, token hay địa chỉ", async () => {
    const boom = setup({ gateway: { readIssue: () => Promise.reject(new Error(`boom ${T_MAI} ${URL_A}`)) } });
    const r = await boom.use.read(MAI, ["SM-1"]);
    expect(r).toEqual({ ok: true, titles: { tickets: [unchecked("SM-1")], stopped: { kind: "unreachable", reason: "network" } } });
    const s = setup();
    await s.use.read(MAI, ["SM-1", "XX-9"]);
    const text = [...boom.lines, ...s.lines].join("\n");
    for (const x of ["SM-1", "XX-9", "Sửa form", T_MAI, "jira.e2e.test", "boom", "mai.k"]) expect(text).not.toContain(x);
  });
});
