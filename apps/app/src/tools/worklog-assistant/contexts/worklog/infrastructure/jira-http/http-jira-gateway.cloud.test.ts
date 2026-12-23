import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { JiraApiToken, JiraBaseUrl, JiraCloudAuth, JiraEmail, JiraPat, JiraWorklogStarted, JqlDate, JqlWindow } from "../../../../shared/ports/jira-gateway.port.ts";
import {
  CONTRACT_CLOUD_AUTH,
  CONTRACT_CLOUD_ME,
  type ContractCloudIssue,
  type ContractReceivedWrite,
  type JiraCloudContractScenario,
  runJiraCloudContract,
} from "../../../../shared/ports/testing/jira-gateway.contract.ts";
import { parseJiraBaseUrl } from "../../domain/jira-base-url.ts";
import { basicAuthorizationOf, cloudWorklogWriteBodyOf, JIRA_CLOUD_PAGE_TOKEN_MAX_LENGTH } from "./cloud-jira-api.ts";
import { adfDocOf } from "./jira-adf.ts";
import { HttpJiraGateway, JIRA_MAX_BODY_BYTES, JIRA_SEARCH_MAX_BODY_BYTES, JIRA_WORKLOG_MAX_BODY_BYTES } from "./http-jira-gateway.ts";
import { stubUnresolvableHost, UNRESOLVABLE_HOST } from "./testing/unresolvable-host.ts";

stubUnresolvableHost();

// 102 AC-11: biến thể Jira Cloud của HttpJiraGateway trên server node:http cục bộ (không mạng thật).

interface Seen {
  readonly method: string;
  readonly url: string;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

interface LocalServer {
  readonly port: number;
  readonly seen: Seen[];
  close(): Promise<void>;
}

const servers: LocalServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()));
});

/** Server cục bộ: ghi lại mọi request (kể cả thân) trước khi gọi `handler`. */
async function listen(handler: (req: Seen, res: http.ServerResponse) => void): Promise<LocalServer> {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const s: Seen = { method: req.method ?? "", url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks).toString("utf8") };
      seen.push(s);
      handler(s, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const s: LocalServer = {
    port: (server.address() as AddressInfo).port,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  servers.push(s);
  return s;
}

async function closedPort(): Promise<number> {
  const s = await listen(() => {});
  servers.splice(servers.indexOf(s), 1);
  await s.close();
  return s.port;
}

const base = (raw: string): JiraBaseUrl => {
  const p = parseJiraBaseUrl(raw);
  if (!p.ok) throw new Error(p.reason);
  return p.url;
};
const json = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const basicOf = (email: string, token: string) => `Basic ${Buffer.from(`${email}:${token}`, "utf8").toString("base64")}`;

const AUTH = CONTRACT_CLOUD_AUTH;
const EXPECTED_JQL = 'worklogAuthor = currentUser() AND worklogDate >= "2026-12-10" AND worklogDate <= "2026-12-12"';
const JQL_RE = /^worklogAuthor = currentUser\(\) AND worklogDate >= "(\d{4}-\d{2}-\d{2})" AND worklogDate <= "(\d{4}-\d{2}-\d{2})"$/;
const WINDOW11: JqlWindow = { from: "2026-12-10" as JqlDate, to: "2026-12-12" as JqlDate };
const dayAt = (started: string, offset: number) => {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)(Z|[+-]\d{2}:?\d{2})$/.exec(started);
  if (!m) return "invalid";
  const iso = `${m[1]}${m[2] === "Z" ? "Z" : `${m[2]!.slice(0, 3)}:${m[2]!.slice(-2)}`}`;
  return new Date(Date.parse(iso) + offset * 60_000).toISOString().slice(0, 10);
};

interface CloudSimOptions {
  readonly me: { readonly accountId: string; readonly email: string; readonly displayName?: string };
  readonly token: string;
  readonly issues: readonly ContractCloudIssue[];
  /** Số ticket mỗi trang search/jql (mặc định theo `maxResults` của request). */
  readonly searchPageSize?: number;
  readonly received?: ContractReceivedWrite[];
  readonly self?: () => string;
}

/**
 * Jira Cloud giả bằng `node:http`: Basic theo cặp email + API token, `GET /rest/api/3/myself`, `POST /rest/api/3/search/jql` (JQL cố định,
 * phân trang `nextPageToken`/`isLast`), worklog phân trang `startAt`, đọc ticket, ghi worklog (tác giả `accountId`). Thân có trường thừa như
 * Jira thật (email, avatar, self).
 */
function cloudSimulator(o: CloudSimOptions): (req: Seen, res: http.ServerResponse) => void {
  const self = o.self ?? (() => "http://jira.internal");
  return (req, res) => {
    const url = new URL(req.url, "http://x");
    const wm = /\/rest\/api\/3\/issue\/([^/]+)\/worklog$/.exec(url.pathname);
    if (req.method === "POST" && wm) {
      let body: unknown;
      try {
        body = JSON.parse(req.body);
      } catch {
        body = "<không phải JSON>";
      }
      o.received?.push({ issueKey: decodeURIComponent(wm[1]!), query: url.search.replace(/^\?/, ""), body });
    }
    if (req.headers.authorization !== basicOf(o.me.email, o.token)) return json(res, 401, { message: `Client must be authenticated at ${self()}` });
    if (url.pathname.endsWith("/rest/api/3/myself")) {
      return json(res, 200, { self: `${self()}/rest/api/3/user?accountId=${o.me.accountId}`, accountId: o.me.accountId, emailAddress: o.me.email, accountType: "atlassian", active: true, ...(o.me.displayName !== undefined ? { displayName: o.me.displayName } : {}) });
    }
    if (url.pathname.endsWith("/rest/api/3/search/jql")) {
      if (req.method !== "POST") return json(res, 405, {});
      const q = JSON.parse(req.body) as { jql: string; maxResults: number; nextPageToken?: string };
      const m = JQL_RE.exec(q.jql);
      if (!m) return json(res, 400, { errorMessages: ["bad jql"] });
      const hits = o.issues.filter((i) => i.worklogs.some((w) => w.author.accountId === o.me.accountId) && i.worklogs.some((w) => dayAt(w.started, 420) >= m[1]! && dayAt(w.started, 420) <= m[2]!));
      const start = q.nextPageToken === undefined ? 0 : Number(Buffer.from(q.nextPageToken, "base64url").toString("utf8").replace("page:", ""));
      const size = o.searchPageSize ?? q.maxResults;
      const page = hits.slice(start, start + size);
      const more = start + size < hits.length;
      return json(res, 200, {
        issues: page.map((i, idx) => ({ id: String(10000 + start + idx), key: i.key, self: `${self()}/rest/api/3/issue/${i.key}`, fields: i.summary !== undefined ? { summary: i.summary } : {} })),
        ...(more ? { nextPageToken: Buffer.from(`page:${start + size}`).toString("base64url") } : {}),
        isLast: !more,
      });
    }
    const im = /\/rest\/api\/3\/issue\/([^/]+?)(\/worklog)?$/.exec(url.pathname);
    const issue = im ? o.issues.find((i) => i.key === decodeURIComponent(im[1]!)) : undefined;
    if (!issue) return json(res, 404, { errorMessages: ["Issue does not exist or you do not have permission to see it."], errors: {} });
    if (im?.[2] === undefined) {
      return json(res, 200, { id: "10001", key: issue.key, self: `${self()}/rest/api/3/issue/10001`, fields: issue.summary !== undefined ? { summary: issue.summary } : {} });
    }
    if (req.method === "POST") {
      const sent = JSON.parse(req.body) as { comment: unknown; started: string; timeSpentSeconds: number };
      return json(res, 201, {
        self: `${self()}/rest/api/3/issue/10001/worklog/700001`,
        author: { self: `${self()}/u`, accountId: o.me.accountId, emailAddress: o.me.email, displayName: o.me.displayName ?? "x" },
        updateAuthor: { accountId: o.me.accountId },
        comment: sent.comment,
        created: "2026-12-11T10:00:00.000+0700",
        updated: "2026-12-11T10:00:00.000+0700",
        started: sent.started,
        timeSpent: "1h 30m",
        timeSpentSeconds: sent.timeSpentSeconds,
        id: "700001",
        issueId: "10001",
      });
    }
    const all = issue.worklogs.map((w) => ({
      self: `${self()}/rest/api/3/issue/${issue.key}/worklog/${w.id}`,
      author: { self: `${self()}/u`, ...w.author, displayName: "Someone", emailAddress: "someone@corp-test.local", avatarUrls: { "48x48": `${self()}/a.png` } },
      // (113) Chuỗi của contract = chữ → tài liệu ADF như Jira Cloud trả; giá trị khác (ADF tự dựng, số…) trả nguyên.
      ...(w.comment === undefined ? {} : { comment: typeof w.comment === "string" ? adfDocOf(w.comment) : w.comment }),
      started: w.started,
      timeSpentSeconds: w.timeSpentSeconds,
      id: w.id,
      issueId: "10000",
    }));
    const startAt = Number(url.searchParams.get("startAt"));
    const size = Number(url.searchParams.get("maxResults"));
    return json(res, 200, { startAt, maxResults: size, total: all.length, worklogs: all.slice(startAt, startAt + size) });
  };
}

function scenarioHandler(scenario: Exclude<JiraCloudContractScenario, { readonly unreachable: unknown }>, received: ContractReceivedWrite[], self: () => string) {
  if ("site" in scenario) return cloudSimulator({ me: scenario.site.me ?? CONTRACT_CLOUD_ME, token: AUTH.apiToken, issues: scenario.site.issues, received, self });
  return (req: Seen, res: http.ServerResponse) => {
    if (req.method === "POST") {
      const url = new URL(req.url, "http://x");
      const wm = /\/rest\/api\/3\/issue\/([^/]+)\/worklog$/.exec(url.pathname);
      if (wm) received.push({ issueKey: decodeURIComponent(wm[1]!), query: url.search.replace(/^\?/, ""), body: JSON.parse(req.body) as unknown });
    }
    if ("status" in scenario) return json(res, scenario.status, { errorMessages: [], errors: {} });
    if ("redirect" in scenario) {
      res.writeHead(scenario.redirect, { location: "http://127.0.0.1:9/login?continue=x" });
      return res.end();
    }
    res.writeHead(200, { "content-type": "text/html" });
    return res.end(`<html><body>proxy ${self()}</body></html>`);
  };
}

runJiraCloudContract("HttpJiraGateway (server node:http cục bộ)", {
  unreachable: ["refused", "dns", "timeout"],
  timeoutMs: 1_500,
  create: async (scenario) => {
    const gateway = new HttpJiraGateway();
    const received: ContractReceivedWrite[] = [];
    if ("unreachable" in scenario) {
      if (scenario.unreachable === "refused") return { gateway, baseUrl: base(`http://127.0.0.1:${await closedPort()}/jira`), calls: () => 0, received: () => received };
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base(`http://${UNRESOLVABLE_HOST}/jira`), calls: () => 0, received: () => received };
      const hang = await listen(() => {});
      return { gateway, baseUrl: base(`http://127.0.0.1:${hang.port}/jira`), calls: () => hang.seen.length, received: () => received };
    }
    let url = "";
    const s = await listen(scenarioHandler(scenario, received, () => url));
    url = `http://127.0.0.1:${s.port}/jira`;
    return { gateway, baseUrl: base(url), calls: () => s.seen.length, received: () => received };
  },
});

describe("adfDocOf, basicAuthorizationOf, thân ghi Cloud (102 D-7, AC-11)", () => {
  const para = (...content: unknown[]) => ({ type: "doc", version: 1, content: [{ type: "paragraph", content }] });
  const t = (text: string) => ({ type: "text", text });
  const br = { type: "hardBreak" };

  it("một dòng → một text; xuống dòng → hardBreak giữa các text; dòng rỗng không sinh text", () => {
    expect(adfDocOf("a")).toEqual(para(t("a")));
    expect(adfDocOf("a\nb")).toEqual(para(t("a"), br, t("b")));
    expect(adfDocOf("a\n\nb")).toEqual(para(t("a"), br, br, t("b")));
    expect(adfDocOf("a\r\nb")).toEqual(adfDocOf("a\nb"));
    expect(adfDocOf("a\rb")).toEqual(adfDocOf("a\nb"));
    expect(adfDocOf("a\r\n\r\nb")).toEqual(adfDocOf("a\n\nb"));
    expect(adfDocOf("\na\n")).toEqual(para(br, t("a"), br));
    expect(adfDocOf("")).toEqual(para());
  });

  it("không bao giờ có text rỗng, chỉ một đoạn, chỉ node text/hardBreak", () => {
    for (const s of ["", "\n", "\r\n\r\n", "x\n\n\ny", " \n "]) {
      const doc = adfDocOf(s);
      expect(doc.content).toHaveLength(1);
      for (const node of doc.content[0].content) {
        expect(["text", "hardBreak"]).toContain(node.type);
        if (node.type === "text") expect(node.text).not.toBe("");
      }
    }
  });

  it("thân ghi: đúng ba khoá comment (ADF) / started / timeSpentSeconds, không author", () => {
    const raw = cloudWorklogWriteBodyOf({ comment: "Họp\nsao-mai/web#1", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 1800 });
    expect(raw).toBe(JSON.stringify({ comment: para(t("Họp"), br, t("sao-mai/web#1")), started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1800 }));
  });

  it("Basic = base64(utf8(email:apiToken)), kể cả email ngoài ASCII", () => {
    const auth: JiraCloudAuth = { flavor: "cloud", email: "mãi.ng@ví-dụ.test" as JiraEmail, apiToken: "tok-0123456789abcdef" as JiraApiToken };
    expect(basicAuthorizationOf(auth)).toBe(`Basic ${Buffer.from("mãi.ng@ví-dụ.test:tok-0123456789abcdef", "utf8").toString("base64")}`);
    expect(Buffer.from(basicAuthorizationOf(auth).slice(6), "base64").toString("utf8")).toBe("mãi.ng@ví-dụ.test:tok-0123456789abcdef");
  });
});

describe("HttpJiraGateway biến thể Cloud (102 D-7, AC-11)", () => {
  const opts = { timeoutMs: 10_000 };
  const ME = CONTRACT_CLOUD_ME;
  const wlog = (id: string, accountId: string | undefined = ME.accountId, started = "2026-12-11T09:00:00.000+0700", timeSpentSeconds = 60) => ({
    id,
    author: accountId === undefined ? {} : { accountId },
    started,
    timeSpentSeconds,
  });
  async function sim(o: Omit<CloudSimOptions, "me" | "token"> & { readonly override?: (req: Seen, res: http.ServerResponse, n: number) => boolean }) {
    const inner = cloudSimulator({ me: ME, token: AUTH.apiToken, ...o });
    let n = 0;
    const s = await listen((req, res) => {
      n++;
      if (o.override?.(req, res, n)) return;
      inner(req, res);
    });
    return { s, baseUrl: base(`http://127.0.0.1:${s.port}/jira`) };
  }
  const secretsOf = (baseUrl: JiraBaseUrl) => [AUTH.apiToken, AUTH.email, "Basic", baseUrl, "127.0.0.1", "worklogAuthor", "currentUser"];
  const expectClean = (result: unknown, baseUrl: JiraBaseUrl, extra: readonly string[] = []) => {
    const text = JSON.stringify(result);
    for (const s of [...secretsOf(baseUrl), ...extra]) expect(text).not.toContain(s);
  };

  it("whoAmI: đúng một GET <base>/rest/api/3/myself, Basic đúng từng byte, Accept JSON, không Cookie; PAT vẫn Bearer tới /rest/api/2/myself", async () => {
    const { s, baseUrl } = await sim({ issues: [] });
    const r = await new HttpJiraGateway().whoAmI(baseUrl, AUTH, opts);
    expect(r).toEqual({ kind: "ok", identity: { key: ME.accountId, name: ME.accountId, displayName: ME.displayName } });
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect([req.method, req.url]).toEqual(["GET", "/jira/rest/api/3/myself"]);
    expect(req.headers["authorization"]).toBe(basicOf(AUTH.email, AUTH.apiToken));
    expect(req.headers["accept"]).toBe("application/json");
    expect(req.headers["cookie"]).toBeUndefined();
    expect(req.headers["content-type"]).toBeUndefined();
    expectClean(r, baseUrl);

    const pat = "PAT-0123456789abcdefWXYZ" as JiraPat;
    await new HttpJiraGateway().whoAmI(baseUrl, pat, opts);
    expect([s.seen[1]!.url, s.seen[1]!.headers["authorization"]]).toEqual(["/jira/rest/api/2/myself", `Bearer ${pat}`]);
  });

  it("whoAmI: email ngoài ASCII → header Basic của UTF-8, đúng một request (fetch tiêm)", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetch = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ accountId: "712020:x" }), { status: 200 });
    };
    const auth: JiraCloudAuth = { flavor: "cloud", email: "mãi@ví-dụ.test" as JiraEmail, apiToken: "tok-0123456789abcdef" as JiraApiToken };
    expect(await new HttpJiraGateway({ fetch }).whoAmI(base("https://e2e-cloud.example.test"), auth, opts)).toMatchObject({ kind: "ok" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://e2e-cloud.example.test/rest/api/3/myself");
    expect([calls[0]!.init.redirect, calls[0]!.init.credentials]).toEqual(["manual", "omit"]);
    const headers = new Headers(calls[0]!.init.headers);
    expect([...headers.keys()].sort()).toEqual(["accept", "authorization"]);
    expect(headers.get("authorization")).toBe(`Basic ${Buffer.from("mãi@ví-dụ.test:tok-0123456789abcdef", "utf8").toString("base64")}`);
  });

  it("whoAmI: 404 → http 404, đúng một request; thân > 64 KiB → not_jira", async () => {
    const s404 = await listen((_req, res) => json(res, 404, {}));
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s404.port}`), AUTH, opts)).toEqual({ kind: "http", status: 404 });
    expect(s404.seen).toHaveLength(1);
    const big = await listen((_req, res) => json(res, 200, { accountId: "712020:x", displayName: "x".repeat(JIRA_MAX_BODY_BYTES) }));
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${big.port}`), AUTH, opts)).toEqual({ kind: "not_jira" });
    expect(big.seen).toHaveLength(1);
  });

  it("listWorklogs: POST /rest/api/3/search/jql, content-type JSON, thân đúng { jql, fields, maxResults }; worklog GET v3 startAt/maxResults=1000; Basic mọi request", async () => {
    const { s, baseUrl } = await sim({ issues: [{ key: "ABC-1", summary: "S", worklogs: [wlog("1")] }, { key: "OPS-7", worklogs: [wlog("2")] }] });
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, AUTH, WINDOW11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 2, requests: 3 });
    expect(s.seen.map((x) => [x.method, x.url])).toEqual([
      ["POST", "/jira/rest/api/3/search/jql"],
      ["GET", "/jira/rest/api/3/issue/ABC-1/worklog?startAt=0&maxResults=1000"],
      ["GET", "/jira/rest/api/3/issue/OPS-7/worklog?startAt=0&maxResults=1000"],
    ]);
    expect(s.seen[0]!.body).toBe(JSON.stringify({ jql: EXPECTED_JQL, fields: ["summary"], maxResults: 50 }));
    expect(s.seen[0]!.headers["content-type"]).toBe("application/json");
    for (const req of s.seen) {
      expect(req.headers["authorization"]).toBe(basicOf(AUTH.email, AUTH.apiToken));
      expect(req.headers["accept"]).toBe("application/json");
      expect(req.headers["cookie"]).toBeUndefined();
    }
    expect(s.seen.slice(1).every((x) => x.headers["content-type"] === undefined && x.body === "")).toBe(true);
    expectClean(r, baseUrl);
  });

  it("(113 D-2) listWorklogs: comment ADF thật (mark, hardBreak, mention, inlineCard, bulletList) → chữ; không phải ADF → null; không thêm request", async () => {
    const t = (text: string, marks?: unknown[]) => (marks ? { type: "text", text, marks } : { type: "text", text });
    const li = (text: string) => ({ type: "listItem", content: [{ type: "paragraph", content: [t(text)] }] });
    const adf1 = { type: "doc", version: 1, content: [{ type: "paragraph", content: [t("Sửa form "), t("đăng nhập", [{ type: "strong" }]), { type: "hardBreak" }, t("sao-mai/web#12")] }] };
    const adf2 = {
      type: "doc",
      version: 1,
      content: [
        { type: "paragraph", content: [t("Họp với "), { type: "mention", attrs: { id: "712020:lan", text: "@Lan" } }, t(" về "), { type: "inlineCard", attrs: { url: "https://jira.e2e.test/browse/SM-3" } }] },
        { type: "bulletList", content: [li("Chốt scope"), li("Chia việc")] },
      ],
    };
    const worklogs = [
      { ...wlog("20001"), comment: adf1 },
      { ...wlog("20002"), comment: adf2 },
      { ...wlog("20003"), comment: 42 },
      wlog("20004"),
    ];
    const { s, baseUrl } = await sim({ issues: [{ key: "SM-1", worklogs }] });
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, AUTH, WINDOW11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(s.seen).toHaveLength(2);
    expect(r.kind === "ok" ? Object.fromEntries(r.worklogs.map((w) => [w.id, w.comment])) : null).toEqual({
      "20001": "Sửa form đăng nhập\nsao-mai/web#12",
      "20002": "Họp với @Lan về https://jira.e2e.test/browse/SM-3\n- Chốt scope\n- Chia việc",
      "20003": null,
      "20004": null,
    });
    expectClean(r, baseUrl, ["712020:lan", "strong", "hardBreak"]);
  });

  it("listWorklogs: 3 trang search (nextPageToken, isLast) → đủ ticket, tổng đúng; trang sau gửi nextPageToken, không lộ token trang", async () => {
    const issues = Array.from({ length: 5 }, (_, i) => ({ key: `ABC-${i + 1}`, summary: `T${i + 1}`, worklogs: [wlog(String(i + 1), ME.accountId, "2026-12-11T09:00:00.000+0700", 600 * (i + 1))] }));
    const { s, baseUrl } = await sim({ issues, searchPageSize: 2 });
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, AUTH, WINDOW11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 5, requests: 8 });
    if (r.kind !== "ok") return;
    expect(r.worklogs.map((w) => [w.issueKey, w.issueSummary, w.author.key, w.timeSpentSeconds])).toEqual(issues.map((i, idx) => [i.key, i.summary, ME.accountId, 600 * (idx + 1)]));
    expect(r.worklogs.reduce((sum, w) => sum + w.timeSpentSeconds, 0)).toBe(600 * 15);
    const searches = s.seen.filter((x) => x.url.endsWith("/search/jql")).map((x) => JSON.parse(x.body) as Record<string, unknown>);
    expect(searches).toHaveLength(3);
    expect(searches[0]).toEqual({ jql: EXPECTED_JQL, fields: ["summary"], maxResults: 50 });
    const t1 = Buffer.from("page:2").toString("base64url");
    const t2 = Buffer.from("page:4").toString("base64url");
    expect(searches[1]).toEqual({ jql: EXPECTED_JQL, fields: ["summary"], maxResults: 50, nextPageToken: t1 });
    expect(searches[2]).toEqual({ jql: EXPECTED_JQL, fields: ["summary"], maxResults: 50, nextPageToken: t2 });
    expectClean(r, baseUrl, [t1, t2]);
  });

  /** Server trả các trang search viết sẵn (thân thô), worklog rỗng cho mọi ticket. */
  async function pages(...bodies: unknown[]) {
    let i = 0;
    const s = await listen((req, res) => {
      if (req.url.endsWith("/search/jql")) return json(res, 200, bodies[i++] ?? { issues: [], isLast: true });
      return json(res, 200, { startAt: 0, maxResults: 1000, total: 0, worklogs: [] });
    });
    return { s, baseUrl: base(`http://127.0.0.1:${s.port}`) };
  }
  const iss = (...keys: string[]) => keys.map((key) => ({ id: "1", key, fields: { summary: key } }));
  const searchCount = (s: LocalServer) => s.seen.filter((x) => x.url.endsWith("/search/jql")).length;

  it("listWorklogs: isLast true dừng dù có nextPageToken; isLast vắng mà có token → đi tiếp", async () => {
    const a = await pages({ issues: iss("A-1"), nextPageToken: "t1", isLast: true });
    expect(await new HttpJiraGateway().listWorklogs(a.baseUrl, AUTH, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(searchCount(a.s)).toBe(1);
    const b = await pages({ issues: iss("A-1"), nextPageToken: "t1" }, { issues: iss("A-2") });
    expect(await new HttpJiraGateway().listWorklogs(b.baseUrl, AUTH, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 2, requests: 4 });
    expect(searchCount(b.s)).toBe(2);
  });

  it("listWorklogs: isLast false không token → incomplete; token lặp → incomplete; khoá trùng giữa trang → incomplete; trang rỗng còn token → incomplete", async () => {
    const cases: [unknown[], number][] = [
      [[{ issues: iss("A-1"), isLast: false }], 1],
      [[{ issues: iss("A-1"), nextPageToken: "t1", isLast: false }, { issues: iss("A-2"), nextPageToken: "t1", isLast: false }], 2],
      [[{ issues: iss("A-1", "A-2"), nextPageToken: "t1", isLast: false }, { issues: iss("A-2", "A-3"), isLast: true }], 2],
      [[{ issues: iss("A-1", "A-1"), isLast: true }], 1],
      [[{ issues: iss("A-1"), nextPageToken: "t1", isLast: false }, { issues: [], nextPageToken: "t2", isLast: false }], 2],
    ];
    for (const [bodies, requests] of cases) {
      const { s, baseUrl } = await pages(...bodies);
      const r = await new HttpJiraGateway().listWorklogs(baseUrl, AUTH, WINDOW11, opts);
      expect(r).toEqual({ kind: "incomplete", requests });
      expect(s.seen).toHaveLength(requests); // không đọc worklog nào khi danh sách ticket không chắc chắn
      expectClean(r, baseUrl, ["t1", "t2"]);
    }
  });

  it("listWorklogs: 51 khoá khác nhau → too_many_issues ngay, server không nhận thêm request nào sau trang đó", async () => {
    const keys = Array.from({ length: 60 }, (_, i) => `ABC-${i + 1}`);
    const { s, baseUrl } = await pages({ issues: iss(...keys.slice(0, 30)), nextPageToken: "t1", isLast: false }, { issues: iss(...keys.slice(30, 51)), nextPageToken: "t2", isLast: false }, { issues: iss(...keys.slice(51)), isLast: true });
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, AUTH, WINDOW11, opts)).toEqual({ kind: "too_many_issues", requests: 2 });
    expect(s.seen).toHaveLength(2);
    // Đúng 50 → ok
    const ok = await pages({ issues: iss(...keys.slice(0, 30)), nextPageToken: "t1", isLast: false }, { issues: iss(...keys.slice(30, 50)), isLast: true });
    expect(await new HttpJiraGateway().listWorklogs(ok.baseUrl, AUTH, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 50, requests: 52 });
  });

  it("listWorklogs: nextPageToken sai kiểu, rỗng hay quá 4096 ký tự; isLast sai kiểu; issues không phải mảng; khoá sai dạng → not_jira", async () => {
    for (const body of [
      { issues: iss("A-1"), nextPageToken: 5, isLast: false },
      { issues: iss("A-1"), nextPageToken: "", isLast: false },
      { issues: iss("A-1"), nextPageToken: "x".repeat(JIRA_CLOUD_PAGE_TOKEN_MAX_LENGTH + 1), isLast: false },
      { issues: iss("A-1"), isLast: "true" },
      { issues: {}, isLast: true },
      { isLast: true },
      { issues: iss("a-1"), isLast: true },
      { issues: [null], isLast: true },
      [],
    ]) {
      const { s, baseUrl } = await pages(body);
      expect(await new HttpJiraGateway().listWorklogs(baseUrl, AUTH, WINDOW11, opts)).toEqual({ kind: "not_jira", requests: 1 });
      expect(s.seen).toHaveLength(1);
    }
    const max = await pages({ issues: iss("A-1"), nextPageToken: "x".repeat(JIRA_CLOUD_PAGE_TOKEN_MAX_LENGTH), isLast: false }, { issues: iss("A-2"), isLast: true });
    expect(await new HttpJiraGateway().listWorklogs(max.baseUrl, AUTH, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 2 });
  });

  it("listWorklogs: trang search > 1 MiB → too_large; trang worklog > 8 MiB → too_large; đúng một request ở trang lỗi", async () => {
    const big = await pages({ issues: iss("A-1"), pad: "x".repeat(JIRA_SEARCH_MAX_BODY_BYTES), isLast: true });
    expect(await new HttpJiraGateway().listWorklogs(big.baseUrl, AUTH, WINDOW11, opts)).toEqual({ kind: "too_large", requests: 1 });
    const s = await listen((req, res) => {
      if (req.url.endsWith("/search/jql")) return json(res, 200, { issues: iss("A-1"), isLast: true });
      return json(res, 200, { startAt: 0, total: 0, worklogs: [], pad: "x".repeat(JIRA_WORKLOG_MAX_BODY_BYTES) });
    });
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), AUTH, WINDOW11, opts)).toEqual({ kind: "too_large", requests: 2 });
    expect(s.seen).toHaveLength(2);
  });

  it("listWorklogs: worklog phân trang, author.accountId → key, kiểm toàn vẹn như Server (id trùng, total đổi → incomplete); accountId sai → not_jira", async () => {
    const mk = (worklogs: unknown[], total: number, startAt = 0) => ({ startAt, maxResults: 1000, total, worklogs });
    const w = (id: string, author: unknown = { accountId: ME.accountId }) => ({ id, author, started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 60 });
    const run = async (...worklogPages: unknown[]) => {
      let i = 0;
      const s = await listen((req, res) => {
        if (req.url.endsWith("/search/jql")) return json(res, 200, { issues: iss("A-1"), isLast: true });
        return json(res, 200, worklogPages[i++]);
      });
      return { r: await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), AUTH, WINDOW11, opts), s };
    };
    const ok = await run(mk([w("1"), w("2", { accountId: "712020:other", key: "mai.k", name: "mai" })], 3), mk([w("3", {})], 3, 2));
    expect(ok.r).toMatchObject({ kind: "ok", issues: 1, requests: 3 });
    if (ok.r.kind === "ok") expect(ok.r.worklogs.map((x) => x.author)).toEqual([{ key: ME.accountId, name: null }, { key: "712020:other", name: null }, { key: null, name: null }]);
    expect(ok.s.seen.slice(1).map((x) => x.url)).toEqual(["/rest/api/3/issue/A-1/worklog?startAt=0&maxResults=1000", "/rest/api/3/issue/A-1/worklog?startAt=2&maxResults=1000"]);
    expect((await run(mk([w("1"), w("2")], 4), mk([w("2"), w("3")], 4, 2))).r).toEqual({ kind: "incomplete", requests: 3 });
    expect((await run(mk([w("1")], 2), mk([w("2")], 3, 1))).r).toEqual({ kind: "incomplete", requests: 3 });
    expect((await run(mk([w("1", { accountId: "có dấu cách" })], 1))).r).toEqual({ kind: "not_jira", requests: 2 });
  });

  it("readIssue: đúng một GET <base>/rest/api/3/issue/<KEY>?fields=summary, Basic, không content-type", async () => {
    const { s, baseUrl } = await sim({ issues: [{ key: "SM-1", summary: "Sao Mai dev", worklogs: [] }] });
    expect(await new HttpJiraGateway().readIssue(baseUrl, AUTH, "SM-1", opts)).toEqual({ kind: "ok", key: "SM-1", summary: "Sao Mai dev" });
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect([req.method, req.url]).toEqual(["GET", "/jira/rest/api/3/issue/SM-1?fields=summary"]);
    expect(req.headers["authorization"]).toBe(basicOf(AUTH.email, AUTH.apiToken));
    expect(req.headers["content-type"]).toBeUndefined();
    const big = await listen((_req, res) => json(res, 200, { key: "SM-1", fields: { summary: "x".repeat(JIRA_MAX_BODY_BYTES) } }));
    expect(await new HttpJiraGateway().readIssue(base(`http://127.0.0.1:${big.port}`), AUTH, "SM-1", opts)).toEqual({ kind: "not_jira" });
  });

  it("addWorklog: đúng một POST <base>/rest/api/3/issue/<KEY>/worklog, không query, Basic, content-type JSON; thân đúng chuỗi ba khoá với comment ADF", async () => {
    const received: ContractReceivedWrite[] = [];
    const { s, baseUrl } = await sim({ issues: [{ key: "SM-1", worklogs: [] }], received });
    const REQ = { comment: 'Họp "daily"\r\nsao-mai/web#1\n\nxong', started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 1800 };
    const r = await new HttpJiraGateway().addWorklog(baseUrl, AUTH, "SM-1", REQ, opts);
    expect(r).toEqual({ kind: "created", worklog: { id: "700001", startedAt: "2026-12-11T02:00:00.000Z", author: { key: ME.accountId, name: null }, timeSpentSeconds: 1800 } });
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect([req.method, req.url]).toEqual(["POST", "/jira/rest/api/3/issue/SM-1/worklog"]);
    expect(req.headers["content-type"]).toBe("application/json");
    expect(req.headers["authorization"]).toBe(basicOf(AUTH.email, AUTH.apiToken));
    expect(req.body).toBe(
      JSON.stringify({
        comment: {
          type: "doc",
          version: 1,
          content: [{ type: "paragraph", content: [{ type: "text", text: 'Họp "daily"' }, { type: "hardBreak" }, { type: "text", text: "sao-mai/web#1" }, { type: "hardBreak" }, { type: "hardBreak" }, { type: "text", text: "xong" }] }],
        },
        started: REQ.started,
        timeSpentSeconds: 1800,
      }),
    );
    expect(req.body).not.toMatch(/author|visibility|"id"/);
    expect(received).toEqual([{ issueKey: "SM-1", query: "", body: JSON.parse(req.body) as unknown }]);
    expectClean(r, baseUrl);
  });

  it("addWorklog: 2xx > 64 KiB → not_jira; tác giả không accountId → author null; accountId sai → not_jira", async () => {
    const created = { id: "700001", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1800, author: { accountId: ME.accountId } };
    const REQ = { comment: "a", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 1800 };
    const at = async (body: unknown) => {
      const s = await listen((_req, res) => json(res, 201, body));
      return new HttpJiraGateway().addWorklog(base(`http://127.0.0.1:${s.port}`), AUTH, "SM-1", REQ, opts);
    };
    expect(await at({ ...created, pad: "x".repeat(JIRA_MAX_BODY_BYTES) })).toEqual({ kind: "not_jira" });
    expect(await at({ ...created, author: { key: "mai.k", name: "mai" } })).toMatchObject({ kind: "created", worklog: { author: { key: null, name: null } } });
    expect(await at({ ...created, author: { accountId: "a b" } })).toEqual({ kind: "not_jira" });
  });

  const REQ = { comment: "a", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 60 };
  const METHODS = ["whoAmI", "listWorklogs", "readIssue", "addWorklog"] as const;
  type Method = (typeof METHODS)[number];
  const callOf = (g: HttpJiraGateway, baseUrl: JiraBaseUrl, method: Method, o = opts): Promise<unknown> =>
    method === "whoAmI"
      ? g.whoAmI(baseUrl, AUTH, o)
      : method === "listWorklogs"
        ? g.listWorklogs(baseUrl, AUTH, WINDOW11, o)
        : method === "readIssue"
          ? g.readIssue(baseUrl, AUTH, "SM-1", o)
          : g.addWorklog(baseUrl, AUTH, "SM-1", REQ, o);

  it.each([401, 403, 404, 429, 500, 503])("HTTP %i ở mọi phương thức: đúng kind, server nhận đúng một request (không thử lại), kết quả sạch", async (status) => {
    for (const method of METHODS) {
      const s = await listen((_req, res) => json(res, status, { errorMessages: ["Lỗi"], errors: {} }));
      const baseUrl = base(`http://127.0.0.1:${s.port}/jira`);
      const r = (await callOf(new HttpJiraGateway(), baseUrl, method)) as { kind: string; status?: number };
      const write = method === "readIssue" || method === "addWorklog";
      const expected = status === 401 ? "unauthorized" : status === 403 ? "forbidden" : status === 404 && write ? "not_found" : "http";
      expect([method, r.kind]).toEqual([method, expected]);
      if (expected === "http") expect(r.status).toBe(status);
      expect([method, s.seen.length]).toEqual([method, 1]);
      expectClean(r, baseUrl);
    }
  });

  it.each([301, 302, 303, 307, 308])("%i với Location sang origin khác ở mọi phương thức → redirect; origin kia nhận 0 request", async (status) => {
    const other = await listen((_req, res) => json(res, 200, { accountId: "712020:x" }));
    for (const method of METHODS) {
      const s = await listen((req, res) => {
        res.writeHead(status, { location: `http://127.0.0.1:${other.port}${req.url}` });
        res.end();
      });
      const r = await callOf(new HttpJiraGateway(), base(`http://127.0.0.1:${s.port}`), method);
      expect([method, r]).toEqual([method, method === "listWorklogs" ? { kind: "redirect", status, requests: 1 } : { kind: "redirect", status }]);
      expect(s.seen).toHaveLength(1);
    }
    expect(other.seen).toHaveLength(0);
  });

  it("timeout ở mọi phương thức → unreachable timeout, đúng một request", async () => {
    for (const method of METHODS) {
      const hang = await listen(() => {});
      const r = await callOf(new HttpJiraGateway({ worklogRequestTimeoutMs: 300 }), base(`http://127.0.0.1:${hang.port}`), method, { timeoutMs: 300 });
      expect([method, r]).toEqual([method, method === "listWorklogs" ? { kind: "unreachable", reason: "timeout", requests: 1 } : { kind: "unreachable", reason: "timeout" }]);
      expect(hang.seen).toHaveLength(1);
    }
  });

  it("khoá ticket sai dạng → ném (lỗi lập trình), không gửi request", async () => {
    const s = await listen((_req, res) => json(res, 200, {}));
    const g = new HttpJiraGateway();
    expect(() => g.readIssue(base(`http://127.0.0.1:${s.port}`), AUTH, "../myself", opts)).toThrow(TypeError);
    await expect(g.addWorklog(base(`http://127.0.0.1:${s.port}`), AUTH, "SM-1/../x", REQ, opts)).rejects.toThrow(TypeError);
    expect(s.seen).toHaveLength(0);
  });

  it("checkServer vẫn đúng một GET /rest/api/2/serverInfo ẩn danh; site Cloud (version có hậu tố) → ok với deploymentType Cloud", async () => {
    const s = await listen((_req, res) => json(res, 200, { version: "1001.0.0-SNAPSHOT", versionNumbers: [1001, 0, 0], deploymentType: "Cloud", baseUrl: "https://x.atlassian.net" }));
    const r = await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), opts);
    expect(r).toEqual({ kind: "ok", version: "1001.0.0-SNAPSHOT", versionNumbers: [1001, 0, 0], deploymentType: "Cloud" });
    expect(s.seen.map((x) => [x.method, x.url, x.headers["authorization"] ?? null])).toEqual([["GET", "/rest/api/2/serverInfo", null]]);
    const s404 = await listen((_req, res) => json(res, 404, {}));
    expect(await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s404.port}`), opts)).toEqual({ kind: "http", status: 404 });
    expect(s404.seen).toHaveLength(1);
  });
});
