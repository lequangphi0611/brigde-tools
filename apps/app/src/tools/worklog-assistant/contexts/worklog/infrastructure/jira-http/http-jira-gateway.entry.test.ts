import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { JiraAuth, JiraBaseUrl, JiraPat, JiraWorklogStarted } from "../../../../shared/ports/jira-gateway.port.ts";
import {
  CONTRACT_CLOUD_AUTH,
  CONTRACT_CLOUD_ME,
  CONTRACT_ENTRY,
  CONTRACT_LOG_KEY,
  CONTRACT_WORKLOG_ME,
  type JiraEntryContractScenario,
  runJiraEntryContract,
} from "../../../../shared/ports/testing/jira-gateway.contract.ts";
import { parseJiraBaseUrl } from "../../domain/jira-base-url.ts";
import { basicAuthorizationOf } from "./cloud-jira-api.ts";
import { HttpJiraGateway } from "./http-jira-gateway.ts";
import { adfDocOf } from "./jira-adf.ts";
import { JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES } from "./jira-responses.ts";
import { stubUnresolvableHost, UNRESOLVABLE_HOST } from "./testing/unresolvable-host.ts";

// 204: đọc và sửa một worklog theo id, cả hai biến thể, trên server node:http cục bộ (không mạng thật).

stubUnresolvableHost();

interface Seen {
  readonly method: string;
  readonly url: string;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}
const servers: http.Server[] = [];
const closeServer = (server: http.Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });
afterEach(async () => {
  await Promise.all(servers.splice(0).map(closeServer));
});

async function listen(handler: (req: Seen, res: http.ServerResponse) => void) {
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
  servers.push(server);
  return { port: (server.address() as AddressInfo).port, seen, server };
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

const PAT = "pat-entry-0123456789abcdef" as JiraPat;
const VARIANTS = [
  { name: "Server", rest: "/rest/api/2", auth: PAT as JiraAuth, header: `Bearer ${PAT}`, author: { ...CONTRACT_WORKLOG_ME } as object, comment: CONTRACT_ENTRY.comment as unknown },
  { name: "Cloud", rest: "/rest/api/3", auth: CONTRACT_CLOUD_AUTH as JiraAuth, header: basicAuthorizationOf(CONTRACT_CLOUD_AUTH), author: { accountId: CONTRACT_CLOUD_ME.accountId } as object, comment: adfDocOf(CONTRACT_ENTRY.comment) as unknown },
] as const;
type Variant = (typeof VARIANTS)[number];

const entryJson = (v: Variant, started: string = CONTRACT_ENTRY.started) => ({
  self: "http://jira.invalid/worklog",
  author: v.author,
  updateAuthor: v.author,
  comment: v.comment,
  created: "2026-12-11T10:00:00.000+0700",
  started,
  timeSpent: "1h 30m",
  timeSpentSeconds: CONTRACT_ENTRY.timeSpentSeconds,
  id: CONTRACT_ENTRY.id,
  issueId: "10001",
});

/** Jira giả lập: `PUT` chỉ sửa khoá có trong thân, như Jira. */
function simulator(v: Variant, scenario: JiraEntryContractScenario) {
  let current: Record<string, unknown> | null = { ...entryJson(v), ...("entry" in scenario && scenario.entry.restricted ? { visibility: { type: "role", value: "Developers" } } : {}) };
  return (req: Seen, res: http.ServerResponse) => {
    if ("status" in scenario) return json(res, scenario.status, { errorMessages: scenario.errorMessages ?? [], errors: {} });
    if ("redirect" in scenario) {
      res.writeHead(scenario.redirect, { location: "http://127.0.0.1:9/login" });
      return res.end();
    }
    if ("notJira" in scenario) {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end("<html>proxy</html>");
    }
    if (req.headers.authorization !== v.header) return json(res, 401, {});
    if (new URL(req.url, "http://x").pathname !== `/jira${v.rest}/issue/${CONTRACT_LOG_KEY}/worklog/${CONTRACT_ENTRY.id}` || current === null) return json(res, 404, { errorMessages: ["Không có"] });
    if (req.method === "PUT") current = { ...current, ...(JSON.parse(req.body) as object) };
    if (req.method === "DELETE") {
      current = null;
      res.writeHead(204);
      return res.end();
    }
    return json(res, 200, current);
  };
}

for (const v of VARIANTS) {
  const cloud = v.name === "Cloud";
  runJiraEntryContract(`HttpJiraGateway (${v.name}, server node:http cục bộ)`, {
    unreachable: ["refused", "dns", "timeout"],
    timeoutMs: 1_000,
    create: async (scenario) => {
      const common = {
        gateway: new HttpJiraGateway(),
        auth: v.auth,
        otherAuth: (cloud ? { ...CONTRACT_CLOUD_AUTH, apiToken: "khac-api-token-0123456789" } : "khac-pat-0123456789abcdef") as JiraAuth,
        author: cloud ? { key: CONTRACT_CLOUD_ME.accountId, name: null } : CONTRACT_WORKLOG_ME,
      };
      if ("unreachable" in scenario && scenario.unreachable === "dns") return { ...common, baseUrl: base(`http://${UNRESOLVABLE_HOST}/jira`), calls: () => 0, received: () => [] };
      const s = await listen("unreachable" in scenario ? () => {} : simulator(v, scenario));
      if ("unreachable" in scenario && scenario.unreachable === "refused") await closeServer(servers.splice(servers.indexOf(s.server), 1)[0]!);
      return {
        ...common,
        baseUrl: base(`http://127.0.0.1:${s.port}/jira`),
        calls: () => s.seen.length,
        received: () =>
          s.seen
            .filter((r) => r.method === "PUT")
            .map((r) => {
              const [, issueKey = "", worklogId = ""] = /\/issue\/([^/]+)\/worklog\/([^/?]+)/.exec(r.url) ?? [];
              return { issueKey, worklogId, body: JSON.parse(r.body) as unknown };
            }),
      };
    },
  });
}

describe.each(VARIANTS)("HttpJiraGateway.readWorklog, updateWorklogStarted: request $name (204 D-2)", (v) => {
  const opts = { timeoutMs: 5_000 };
  const NEXT = "2026-12-10T09:15:00.000+0700" as JiraWorklogStarted;
  const g = new HttpJiraGateway();
  const answering = async (body: unknown) => base(`http://127.0.0.1:${(await listen((_req, res) => json(res, 200, body))).port}`);

  it("đọc: đúng một GET, đúng header xác thực, không thân, không Cookie", async () => {
    const s = await listen(simulator(v, { entry: {} }));
    await g.readWorklog(base(`http://127.0.0.1:${s.port}/jira`), v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts);
    expect(s.seen.map((r) => [r.method, r.url, r.body])).toEqual([["GET", `/jira${v.rest}/issue/SM-1/worklog/10042`, ""]]);
    expect(s.seen[0]?.headers).toMatchObject({ authorization: v.header, accept: "application/json" });
    expect(s.seen[0]?.headers["cookie"]).toBeUndefined();
  });

  it("sửa: đúng một PUT với adjustEstimate=leave, JSON, thân nguyên văn chỉ có started", async () => {
    const s = await listen(simulator(v, { entry: {} }));
    await g.updateWorklogStarted(base(`http://127.0.0.1:${s.port}/jira`), v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, NEXT, opts);
    expect(s.seen.map((r) => [r.method, r.url, r.body])).toEqual([["PUT", `/jira${v.rest}/issue/SM-1/worklog/10042?adjustEstimate=leave`, `{"started":"${NEXT}"}`]]);
    expect(s.seen[0]?.headers).toMatchObject({ authorization: v.header, "content-type": "application/json" });
  });

  it("xoá (207): đúng một DELETE với adjustEstimate=auto, không thân, không content-type", async () => {
    const s = await listen(simulator(v, { entry: {} }));
    expect(await g.deleteWorklog(base(`http://127.0.0.1:${s.port}/jira`), v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).toEqual({ kind: "deleted" });
    expect(s.seen.map((r) => [r.method, r.url, r.body])).toEqual([["DELETE", `/jira${v.rest}/issue/SM-1/worklog/10042?adjustEstimate=auto`, ""]]);
    expect(s.seen[0]?.headers).toMatchObject({ authorization: v.header, accept: "application/json" });
    expect(s.seen[0]?.headers["content-type"]).toBeUndefined();
  });

  it.each([302, 307, 308])("%i sang origin khác: origin kia không nhận gì", async (status) => {
    const other = await listen((_req, res) => json(res, 200, entryJson(v, NEXT)));
    const s = await listen((req, res) => {
      res.writeHead(status, { location: `http://127.0.0.1:${other.port}${req.url}` });
      res.end();
    });
    const url = base(`http://127.0.0.1:${s.port}`);
    expect(await g.updateWorklogStarted(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, NEXT, opts)).toEqual({ kind: "redirect", status });
    expect(await g.readWorklog(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).toEqual({ kind: "redirect", status });
    expect(await g.deleteWorklog(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).toEqual({ kind: "redirect", status });
    expect(other.seen).toHaveLength(0);
  });

  it("2xx là worklog khác id, thiếu started, hay quá 1 MiB → not_jira; lần xoá có thân cũng vậy", async () => {
    for (const body of [{ ...entryJson(v), id: "10043" }, { ...entryJson(v), started: undefined }, { ...entryJson(v), pad: "x".repeat(JIRA_WORKLOG_ENTRY_MAX_BODY_BYTES) }]) {
      const url = await answering(body);
      expect(await g.readWorklog(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).toEqual({ kind: "not_jira" });
      expect(await g.updateWorklogStarted(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, NEXT, opts)).toEqual({ kind: "not_jira" });
      expect(await g.deleteWorklog(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).toEqual({ kind: "not_jira" });
    }
  });

  it("đọc (207): mô tả Cloud có ảnh hay link trên chữ → richComment; Server là chuỗi nên không", async () => {
    const link = { type: "text", text: "Sửa form", marks: [{ type: "link", attrs: { href: "https://x.invalid" } }] };
    const media = { type: "mediaSingle", content: [{ type: "media", attrs: { id: "1" } }] };
    for (const content of [[{ type: "paragraph", content: [link] }], [{ type: "paragraph", content: [] }, media]]) {
      const url = await answering({ ...entryJson(v), ...(v.name === "Cloud" ? { comment: { type: "doc", version: 1, content } } : {}) });
      expect(await g.readWorklog(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).toMatchObject({ kind: "ok", richComment: v.name === "Cloud" });
    }
  });

  it("xoá (207): chỉ 204 là đã xoá; 200, 202 thân rỗng (proxy, trang đăng nhập) → not_jira", async () => {
    for (const [status, kind] of [[204, "deleted"], [200, "not_jira"], [202, "not_jira"]] as const) {
      const s = await listen((_req, res) => {
        res.writeHead(status);
        res.end();
      });
      expect((await g.deleteWorklog(base(`http://127.0.0.1:${s.port}`), v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).kind).toBe(kind);
    }
  });

  it("mô tả dài hơn 64 KiB vẫn đọc được", async () => {
    const long = "x".repeat(100 * 1024);
    const url = await answering({ ...entryJson(v), comment: v.name === "Cloud" ? adfDocOf(long) : long });
    expect((await g.readWorklog(url, v.auth, CONTRACT_LOG_KEY, CONTRACT_ENTRY.id, opts)).kind).toBe("ok");
  });
});
