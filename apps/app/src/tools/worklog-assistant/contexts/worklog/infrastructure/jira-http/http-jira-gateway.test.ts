import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraPat, JiraServerProbe, JiraWorklogStarted, JqlDate, JqlWindow } from "../../../../shared/ports/jira-gateway.port.ts";
import {
  CONTRACT_WORKLOG_ME,
  runJiraGatewayContract,
  runJiraLogContract,
  runJiraWhoAmIContract,
  runJiraWorklogsContract,
  type ContractIssue,
  type ContractReceivedWrite,
  type JiraContractScenario,
  type JiraLogContractScenario,
  type JiraMyselfContractScenario,
} from "../../../../shared/ports/testing/jira-gateway.contract.ts";
import { parseJiraBaseUrl } from "../../domain/jira-base-url.ts";
import { HttpJiraGateway, JIRA_MAX_BODY_BYTES, JIRA_SEARCH_MAX_BODY_BYTES, JIRA_WORKLOG_MAX_BODY_BYTES } from "./http-jira-gateway.ts";
import { stubUnresolvableHost, UNRESOLVABLE_HOST } from "./testing/unresolvable-host.ts";

const dnsLookups = stubUnresolvableHost();

interface Seen {
  readonly method: string;
  readonly url: string;
  readonly headers: http.IncomingHttpHeaders;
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

async function listen(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<LocalServer> {
  const seen: Seen[] = [];
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers });
    handler(req, res);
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

/** Cổng vừa được cấp rồi đóng: kết nối tới sẽ bị từ chối. */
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

function handlerFor(scenario: JiraContractScenario, self: () => string): (req: http.IncomingMessage, res: http.ServerResponse) => void {
  if ("serverInfo" in scenario) {
    return (_req, res) => json(res, 200, { baseUrl: self(), serverTitle: "Jira", buildNumber: 912000, ...scenario.serverInfo });
  }
  if ("status" in scenario) return (_req, res) => json(res, scenario.status, { errorMessages: [`fail at ${self()}`] });
  if ("redirect" in scenario) {
    return (_req, res) => {
      res.writeHead(scenario.redirect, { location: "http://127.0.0.1:9/login?os_destination=x" });
      res.end();
    };
  }
  return (_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<html><body>proxy ${self()}</body></html>`);
  };
}

runJiraGatewayContract("HttpJiraGateway (server node:http cục bộ)", {
  unreachable: ["refused", "dns", "timeout"],
  timeoutMs: 1_500,
  create: async (scenario) => {
    const gateway = new HttpJiraGateway();
    if ("unreachable" in scenario) {
      if (scenario.unreachable === "refused") return { gateway, baseUrl: base(`http://127.0.0.1:${await closedPort()}/jira`), calls: () => 0 };
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base(`http://${UNRESOLVABLE_HOST}/jira`), calls: () => 0 };
      const hang = await listen(() => {}); // timeout: nhận request, không bao giờ trả lời
      return { gateway, baseUrl: base(`http://127.0.0.1:${hang.port}/jira`), calls: () => hang.seen.length };
    }
    let url = "";
    const s = await listen(handlerFor(scenario, () => url));
    url = `http://127.0.0.1:${s.port}/jira`;
    return { gateway, baseUrl: base(url), calls: () => s.seen.length };
  },
});

describe("HttpJiraGateway (088 AC-15, ADR-0044)", () => {
  const opts = { timeoutMs: 5_000 };

  it("đúng một GET <base>/rest/api/2/serverInfo, Accept: application/json, không Authorization, không Cookie", async () => {
    const s = await listen((_req, res) => json(res, 200, { version: "9.12.0" }));
    const r = await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}/jira`), opts);
    expect(r.kind).toBe("ok");
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect(req.method).toBe("GET");
    expect(req.url).toBe("/jira/rest/api/2/serverInfo");
    expect(req.headers["accept"]).toBe("application/json");
    expect(req.headers["authorization"]).toBeUndefined();
    expect(req.headers["cookie"]).toBeUndefined();
    expect(req.headers["proxy-authorization"]).toBeUndefined();
  });

  it("không đường dẫn ngữ cảnh → /rest/api/2/serverInfo", async () => {
    const s = await listen((_req, res) => json(res, 200, { version: "9.12.0" }));
    await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), opts);
    expect(s.seen.map((x) => x.url)).toEqual(["/rest/api/2/serverInfo"]);
  });

  it("302 sang origin khác → redirect, origin kia không nhận request nào", async () => {
    const other = await listen((_req, res) => json(res, 200, { version: "9.12.0" }));
    const s = await listen((_req, res) => {
      res.writeHead(302, { location: `http://127.0.0.1:${other.port}/rest/api/2/serverInfo` });
      res.end();
    });
    expect(await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), opts)).toEqual({ kind: "redirect", status: 302 });
    expect(s.seen).toHaveLength(1);
    expect(other.seen).toHaveLength(0);
  });

  it("không trả lời quá timeout → unreachable/timeout", async () => {
    const s = await listen(() => {});
    const started = Date.now();
    expect(await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), { timeoutMs: 300 })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("đã gửi header nhưng thân treo quá timeout → unreachable/timeout", async () => {
    const s = await listen((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write('{"version":');
    });
    expect(await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), { timeoutMs: 300 })).toEqual({ kind: "unreachable", reason: "timeout" });
  });

  it("signal của người gọi bị huỷ → unreachable/timeout, không chờ hết timeout", async () => {
    const s = await listen(() => {});
    const ac = new AbortController();
    const p = new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), { timeoutMs: 10_000, signal: ac.signal });
    setTimeout(() => ac.abort(), 50);
    const started = Date.now();
    expect(await p).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("cổng đóng → refused; tên không phân giải → dns", async () => {
    const g = new HttpJiraGateway();
    expect(await g.checkServer(base(`http://127.0.0.1:${await closedPort()}`), opts)).toEqual({ kind: "unreachable", reason: "refused" });
    expect(await g.checkServer(base(`http://${UNRESOLVABLE_HOST}`), opts)).toEqual({ kind: "unreachable", reason: "dns" });
    expect(dnsLookups()).toBe(1); // qua lookup giả, không ra DNS của máy
  });

  const pad = (n: number) => "x".repeat(n);

  it(`thân > ${JIRA_MAX_BODY_BYTES} byte → not_jira (có content-length và chunked)`, async () => {
    const big = JSON.stringify({ version: "9.12.0", pad: pad(JIRA_MAX_BODY_BYTES) });
    const withLength = await listen((_req, res) => json(res, 200, JSON.parse(big)));
    const chunked = await listen((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write(big.slice(0, 1000));
      res.end(big.slice(1000));
    });
    const g = new HttpJiraGateway();
    expect(await g.checkServer(base(`http://127.0.0.1:${withLength.port}`), opts)).toEqual({ kind: "not_jira" });
    expect(await g.checkServer(base(`http://127.0.0.1:${chunked.port}`), opts)).toEqual({ kind: "not_jira" });
  });

  it("thân vừa dưới giới hạn → ok", async () => {
    const head = JSON.stringify({ version: "9.12.0", pad: "" });
    const s = await listen((_req, res) => json(res, 200, { version: "9.12.0", pad: pad(JIRA_MAX_BODY_BYTES - head.length) }));
    expect((await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), opts)).kind).toBe("ok");
  });

  it.each([
    ["không phải JSON", (res: http.ServerResponse) => (res.writeHead(200, { "content-type": "application/json" }), res.end("{oops"))],
    ["mảng JSON", (res: http.ServerResponse) => json(res, 200, [{ version: "9.12.0" }])],
    ["thiếu version", (res: http.ServerResponse) => json(res, 200, { serverTitle: "Jira" })],
    ["version là số", (res: http.ServerResponse) => json(res, 200, { version: 9 })],
    ["version sai dạng", (res: http.ServerResponse) => json(res, 200, { version: "9.12.0-SNAPSHOT" })],
    ["version quá dài", (res: http.ServerResponse) => json(res, 200, { version: "1".repeat(41) })],
    ["204 không thân", (res: http.ServerResponse) => (res.writeHead(204), res.end())],
  ])("%s → not_jira", async (_name, respond) => {
    const s = await listen((_req, res) => respond(res));
    expect(await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), opts)).toEqual({ kind: "not_jira" });
  });

  it("versionNumbers không phải mảng số nguyên ≥ 0 → tách từ version; deploymentType không phải chuỗi ngắn → null", async () => {
    const cases: Array<[unknown, JiraServerProbe]> = [
      [{ version: "9.12.0", versionNumbers: ["9", "12"], deploymentType: 1 }, { kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: null }],
      [{ version: "9.12.0", versionNumbers: [9, -1], deploymentType: "x".repeat(21) }, { kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: null }],
      [{ version: "9.12.0", versionNumbers: [9, 12.5] }, { kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: null }],
      [{ version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "x".repeat(20) }, { kind: "ok", version: "9.12.0", versionNumbers: [9, 12, 0], deploymentType: "x".repeat(20) }],
    ];
    for (const [body, expected] of cases) {
      const s = await listen((_req, res) => json(res, 200, body));
      expect(await new HttpJiraGateway().checkServer(base(`http://127.0.0.1:${s.port}`), opts)).toEqual(expected);
    }
  });

  it("lỗi TLS (fetch tiêm) → tls; lỗi lạ → network; kết quả không mang message hay host", async () => {
    const throwing = (code: string) => async () => {
      throw new TypeError("fetch failed jira.corp-test.local", { cause: Object.assign(new Error(`${code} jira.corp-test.local`), { code }) });
    };
    const url = base("https://jira.corp-test.local/jira");
    for (const [code, reason] of [["SELF_SIGNED_CERT_IN_CHAIN", "tls"], ["ERR_TLS_CERT_ALTNAME_INVALID", "tls"], ["ECONNRESET", "network"]] as const) {
      const r = await new HttpJiraGateway({ fetch: throwing(code) }).checkServer(url, opts);
      expect(r).toEqual({ kind: "unreachable", reason });
      expect(JSON.stringify(r)).not.toMatch(/corp-test|fetch failed/);
    }
  });

  it("fetch tiêm nhận redirect: manual, credentials: omit, chỉ header Accept", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetch = async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ version: "9.12.0" }), { status: 200 });
    };
    await new HttpJiraGateway({ fetch }).checkServer(base("https://jira.corp-test.local/jira"), opts);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://jira.corp-test.local/jira/rest/api/2/serverInfo");
    expect(calls[0]!.init?.redirect).toBe("manual");
    expect(calls[0]!.init?.credentials).toBe("omit");
    expect([...new Headers(calls[0]!.init?.headers).keys()]).toEqual(["accept"]);
  });
});

// ---- 089: whoAmI (GET /rest/api/2/myself, Bearer PAT) ----

const PAT = "test-pat-0123456789abcdefWXYZ" as JiraPat;

function myselfHandler(scenario: JiraMyselfContractScenario, token: JiraPat, self: () => string): (req: http.IncomingMessage, res: http.ServerResponse) => void {
  if ("user" in scenario) {
    // Như Jira: chỉ token đúng được 200; token khác → 401.
    return (req, res) =>
      req.headers.authorization === `Bearer ${token}`
        ? json(res, 200, { self: `${self()}/rest/api/2/user?username=${scenario.user.name}`, emailAddress: "x@corp-test.local", active: true, ...scenario.user })
        : json(res, 401, { message: `Client must be authenticated at ${self()}` });
  }
  return handlerFor(scenario as JiraContractScenario, self);
}

runJiraWhoAmIContract("HttpJiraGateway (server node:http cục bộ)", {
  unreachable: ["refused", "dns", "timeout"],
  timeoutMs: 1_500,
  create: async (scenario) => {
    const gateway = new HttpJiraGateway();
    if ("unreachable" in scenario) {
      if (scenario.unreachable === "refused") return { gateway, baseUrl: base(`http://127.0.0.1:${await closedPort()}/jira`), token: PAT, calls: () => 0 };
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base(`http://${UNRESOLVABLE_HOST}/jira`), token: PAT, calls: () => 0 };
      const hang = await listen(() => {});
      return { gateway, baseUrl: base(`http://127.0.0.1:${hang.port}/jira`), token: PAT, calls: () => hang.seen.length };
    }
    let url = "";
    const s = await listen(myselfHandler(scenario, PAT, () => url));
    url = `http://127.0.0.1:${s.port}/jira`;
    return { gateway, baseUrl: base(url), token: PAT, calls: () => s.seen.length };
  },
});

describe("HttpJiraGateway.whoAmI (089 D-2, AC-19, ADR-0044 bổ sung 089)", () => {
  const opts = { timeoutMs: 5_000 };
  const J = { key: "JIRAUSER10101", name: "mai.jira-zq", displayName: "Mai Nguyen (Jira)" };

  it("đúng một GET <base>/rest/api/2/myself, Authorization: Bearer <token>, Accept: application/json, không Cookie", async () => {
    const s = await listen((_req, res) => json(res, 200, J));
    const r = await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}/jira`), PAT, opts);
    expect(r).toEqual({ kind: "ok", identity: J });
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect(req.method).toBe("GET");
    expect(req.url).toBe("/jira/rest/api/2/myself");
    expect(req.headers["authorization"]).toBe(`Bearer ${PAT}`);
    expect(req.headers["accept"]).toBe("application/json");
    expect(req.headers["cookie"]).toBeUndefined();
    expect(req.headers["proxy-authorization"]).toBeUndefined();
  });

  it("không đường dẫn ngữ cảnh → /rest/api/2/myself", async () => {
    const s = await listen((_req, res) => json(res, 200, J));
    await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts);
    expect(s.seen.map((x) => x.url)).toEqual(["/rest/api/2/myself"]);
  });

  it.each([301, 302, 303, 307, 308])("%i sang origin khác → redirect; origin kia không nhận request nào (Authorization không rời origin)", async (status) => {
    const other = await listen((_req, res) => json(res, 200, J));
    const s = await listen((_req, res) => {
      res.writeHead(status, { location: `http://127.0.0.1:${other.port}/rest/api/2/myself` });
      res.end();
    });
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts)).toEqual({ kind: "redirect", status });
    expect(s.seen).toHaveLength(1);
    expect(other.seen).toHaveLength(0);
  });

  it("302 cùng origin → redirect, không đi theo (đúng một request)", async () => {
    const s = await listen((req, res) => {
      if (req.url === "/login") return json(res, 200, J);
      res.writeHead(302, { location: "/login" });
      res.end();
    });
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts)).toEqual({ kind: "redirect", status: 302 });
    expect(s.seen.map((x) => x.url)).toEqual(["/rest/api/2/myself"]);
  });

  it("401 → unauthorized, 403 → forbidden, 500 → http 500; mỗi lần một request", async () => {
    const g = new HttpJiraGateway();
    for (const [status, expected] of [
      [401, { kind: "unauthorized" }],
      [403, { kind: "forbidden" }],
      [500, { kind: "http", status: 500 }],
    ] as const) {
      const s = await listen((_req, res) => json(res, status, { errorMessages: ["x"] }));
      expect(await g.whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts)).toEqual(expected);
      expect(s.seen).toHaveLength(1);
    }
  });

  const pad = (n: number) => "x".repeat(n);

  it(`thân > ${JIRA_MAX_BODY_BYTES} byte → not_jira (có content-length và chunked)`, async () => {
    const big = JSON.stringify({ ...J, pad: pad(JIRA_MAX_BODY_BYTES) });
    const withLength = await listen((_req, res) => json(res, 200, JSON.parse(big)));
    const chunked = await listen((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write(big.slice(0, 1000));
      res.end(big.slice(1000));
    });
    const g = new HttpJiraGateway();
    expect(await g.whoAmI(base(`http://127.0.0.1:${withLength.port}`), PAT, opts)).toEqual({ kind: "not_jira" });
    expect(await g.whoAmI(base(`http://127.0.0.1:${chunked.port}`), PAT, opts)).toEqual({ kind: "not_jira" });
  });

  it.each([
    ["không phải JSON", (res: http.ServerResponse) => (res.writeHead(200, { "content-type": "application/json" }), res.end("{oops"))],
    ["HTML", (res: http.ServerResponse) => (res.writeHead(200, { "content-type": "text/html" }), res.end("<html>login</html>"))],
    ["mảng JSON", (res: http.ServerResponse) => json(res, 200, [J])],
    ["null", (res: http.ServerResponse) => json(res, 200, null)],
    ["thiếu key", (res: http.ServerResponse) => json(res, 200, { name: J.name })],
    ["thiếu name", (res: http.ServerResponse) => json(res, 200, { key: J.key })],
    ["key là số", (res: http.ServerResponse) => json(res, 200, { key: 10101, name: J.name })],
    ["key rỗng", (res: http.ServerResponse) => json(res, 200, { key: "", name: J.name })],
    ["name quá dài", (res: http.ServerResponse) => json(res, 200, { key: J.key, name: "n".repeat(256) })],
    ["key có ký tự điều khiển", (res: http.ServerResponse) => json(res, 200, { key: "k\n", name: J.name })],
    ["204 không thân", (res: http.ServerResponse) => (res.writeHead(204), res.end())],
  ])("%s → not_jira", async (_name, respond) => {
    const s = await listen((_req, res) => respond(res));
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts)).toEqual({ kind: "not_jira" });
  });

  it("displayName sai dạng/vắng → null; trường thừa của myself không đi ra", async () => {
    for (const displayName of [undefined, null, 1, "", "d".repeat(256), "a\u0007"]) {
      const s = await listen((_req, res) => json(res, 200, { key: J.key, name: J.name, displayName, emailAddress: "mai@corp-test.local", avatarUrls: {} }));
      expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts)).toEqual({ kind: "ok", identity: { key: J.key, name: J.name, displayName: null } });
    }
  });

  it("không trả lời quá timeout → unreachable/timeout; signal của người gọi bị huỷ → timeout ngay", async () => {
    const s = await listen(() => {});
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, { timeoutMs: 300 })).toEqual({ kind: "unreachable", reason: "timeout" });
    const ac = new AbortController();
    const p = new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, { timeoutMs: 10_000, signal: ac.signal });
    setTimeout(() => ac.abort(), 50);
    const started = Date.now();
    expect(await p).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("cổng đóng → refused", async () => {
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${await closedPort()}`), PAT, opts)).toEqual({ kind: "unreachable", reason: "refused" });
  });

  it("fetch tiêm: đúng URL, redirect: manual, credentials: omit, chỉ header Accept + Authorization", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetch = async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify(J), { status: 200 });
    };
    await new HttpJiraGateway({ fetch }).whoAmI(base("https://jira.corp-test.local/jira"), PAT, opts);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://jira.corp-test.local/jira/rest/api/2/myself");
    expect(calls[0]!.init?.method).toBe("GET");
    expect(calls[0]!.init?.redirect).toBe("manual");
    expect(calls[0]!.init?.credentials).toBe("omit");
    const headers = new Headers(calls[0]!.init?.headers);
    expect([...headers.keys()].sort()).toEqual(["accept", "authorization"]);
    expect(headers.get("authorization")).toBe(`Bearer ${PAT}`);
  });

  it("lỗi mạng mang token/host trong message → chỉ mã, không token, không host", async () => {
    const throwing = (code: string) => async () => {
      throw new TypeError(`fetch failed jira.corp-test.local ${PAT}`, { cause: Object.assign(new Error(`${code} jira.corp-test.local Bearer ${PAT}`), { code }) });
    };
    const url = base("https://jira.corp-test.local/jira");
    for (const [code, reason] of [["SELF_SIGNED_CERT_IN_CHAIN", "tls"], ["ECONNRESET", "network"], ["ENOTFOUND", "dns"]] as const) {
      const r = await new HttpJiraGateway({ fetch: throwing(code) }).whoAmI(url, PAT, opts);
      expect(r).toEqual({ kind: "unreachable", reason });
      expect(JSON.stringify(r)).not.toMatch(/corp-test|fetch failed|0123456789abcdef/);
    }
  });

  it("checkServer vẫn không gửi Authorization sau khi đã dùng whoAmI trên cùng instance", async () => {
    const s = await listen((req, res) => (req.url?.endsWith("/myself") ? json(res, 200, J) : json(res, 200, { version: "9.12.0" })));
    const g = new HttpJiraGateway();
    await g.whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts);
    await g.checkServer(base(`http://127.0.0.1:${s.port}`), opts);
    expect(s.seen.map((x) => [x.url, x.headers["authorization"] ?? null])).toEqual([
      ["/rest/api/2/myself", `Bearer ${PAT}`],
      ["/rest/api/2/serverInfo", null],
    ]);
  });
});

// ---- 090: listWorklogs (GET /rest/api/2/search + /rest/api/2/issue/{key}/worklog, Bearer PAT) ----

interface SimOptions {
  /** Token hợp lệ và người dùng Jira của nó (`currentUser()`). */
  readonly token: string;
  readonly me: { readonly key: string; readonly name: string };
  readonly issues: readonly ContractIssue[];
  /** Múi giờ hồ sơ Jira của `worklogDate` (phút); mặc định 420. */
  readonly jqlOffsetMinutes?: number;
  /** Số worklog Jira trả mỗi trang (Jira có thể giới hạn `maxResults`); mặc định theo `maxResults` của request. */
  readonly pageSize?: number;
  /** Jira bỏ qua `startAt`/`maxResults`: luôn trả mọi worklog từ 0 (có `startAt: 0`). */
  readonly ignorePaging?: boolean;
  /** Ghi đè trả lời cho một request (trả `true` khi đã trả lời). */
  readonly override?: (req: http.IncomingMessage, res: http.ServerResponse, n: number) => boolean;
  readonly delayMs?: number;
}

const JQL_RE = /^worklogAuthor = currentUser\(\) AND worklogDate >= "(\d{4}-\d{2}-\d{2})" AND worklogDate <= "(\d{4}-\d{2}-\d{2})"$/;
const dayAt = (started: string, offset: number) => {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?)(Z|[+-]\d{2}:?\d{2})$/.exec(started);
  if (!m) return "invalid";
  const iso = `${m[1]}${m[2] === "Z" ? "Z" : `${m[2]!.slice(0, 3)}:${m[2]!.slice(-2)}`}`;
  return new Date(Date.parse(iso) + offset * 60_000).toISOString().slice(0, 10);
};
const authored = (a: ContractIssue["worklogs"][number]["author"], me: SimOptions["me"]) => (a.key !== undefined ? a.key === me.key : a.name === me.name);

/** Jira giả bằng `node:http`: JQL cố định của adapter, `currentUser()` theo Bearer, phân trang worklog; thân có trường thừa như Jira thật. */
function jiraSimulator(o: SimOptions): (req: http.IncomingMessage, res: http.ServerResponse) => void {
  let n = 0;
  const respond = (req: http.IncomingMessage, res: http.ServerResponse) => {
    n++;
    if (o.override?.(req, res, n)) return;
    if (req.headers.authorization !== `Bearer ${o.token}`) return json(res, 401, { message: "Client must be authenticated" });
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname.endsWith("/rest/api/2/search")) {
      const m = JQL_RE.exec(url.searchParams.get("jql") ?? "");
      if (!m) return json(res, 400, { errorMessages: ["bad jql"] });
      const [from, to] = [m[1]!, m[2]!];
      const offset = o.jqlOffsetMinutes ?? 420;
      const hits = o.issues.filter((i) => i.worklogs.some((w) => authored(w.author, o.me)) && i.worklogs.some((w) => dayAt(w.started, offset) >= from && dayAt(w.started, offset) <= to));
      const max = Number(url.searchParams.get("maxResults"));
      return json(res, 200, {
        expand: "names,schema",
        startAt: 0,
        maxResults: max,
        total: hits.length,
        issues: hits.slice(0, max).map((i, idx) => ({ id: String(10000 + idx), self: `http://jira.internal/rest/api/2/issue/${i.key}`, key: i.key, fields: i.summary !== undefined ? { summary: i.summary } : {} })),
      });
    }
    const wm = /\/rest\/api\/2\/issue\/([^/]+)\/worklog$/.exec(url.pathname);
    const issue = wm ? o.issues.find((i) => i.key === wm[1]) : undefined;
    if (!issue) return json(res, 404, { errorMessages: ["Issue Does Not Exist"] });
    const all = issue.worklogs.map((w) => ({
      self: `http://jira.internal/rest/api/2/issue/${issue.key}/worklog/${w.id}`,
      author: { self: "http://jira.internal/u", ...w.author, displayName: "Someone", emailAddress: "someone@corp-test.local", avatarUrls: { "48x48": "http://jira.internal/a.png" } },
      updateAuthor: { key: "JIRAUSER1", name: "admin" },
      ...(w.comment !== undefined ? { comment: w.comment } : {}),
      created: w.started,
      updated: w.started,
      started: w.started,
      timeSpent: "1h",
      timeSpentSeconds: w.timeSpentSeconds,
      id: w.id,
      issueId: "10000",
    }));
    if (o.ignorePaging) return json(res, 200, { startAt: 0, maxResults: all.length, total: all.length, worklogs: all });
    const startAt = Number(url.searchParams.get("startAt"));
    const size = Math.min(o.pageSize ?? Number.MAX_SAFE_INTEGER, Number(url.searchParams.get("maxResults")));
    return json(res, 200, { startAt, maxResults: size, total: all.length, worklogs: all.slice(startAt, startAt + size) });
  };
  return (req, res) => {
    if (o.delayMs) setTimeout(() => respond(req, res), o.delayMs);
    else respond(req, res);
  };
}

const WINDOW11: JqlWindow = { from: "2026-12-10" as JqlDate, to: "2026-12-12" as JqlDate };
const ME = CONTRACT_WORKLOG_ME;
const wlog = (id: string, started = "2026-12-11T09:00:00.000+0700", author: { key?: string; name?: string } = ME, timeSpentSeconds = 60) => ({ id, author, started, timeSpentSeconds });

runJiraWorklogsContract("HttpJiraGateway (server node:http cục bộ)", {
  unreachable: ["refused", "dns", "timeout"],
  timeoutMs: 1_500,
  create: async (scenario) => {
    const gateway = new HttpJiraGateway();
    if ("unreachable" in scenario) {
      if (scenario.unreachable === "refused") return { gateway, baseUrl: base(`http://127.0.0.1:${await closedPort()}/jira`), token: PAT, calls: () => 0 };
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base(`http://${UNRESOLVABLE_HOST}/jira`), token: PAT, calls: () => 0 };
      const hang = await listen(() => {});
      return { gateway, baseUrl: base(`http://127.0.0.1:${hang.port}/jira`), token: PAT, calls: () => hang.seen.length };
    }
    let url = "";
    const handler = "issues" in scenario ? jiraSimulator({ token: PAT, me: ME, issues: scenario.issues }) : handlerFor(scenario as JiraContractScenario, () => url);
    const s = await listen(handler);
    url = `http://127.0.0.1:${s.port}/jira`;
    return { gateway, baseUrl: base(url), token: PAT, calls: () => s.seen.length };
  },
});

describe("HttpJiraGateway.listWorklogs (090 D-4, AC-16, ADR-0044 bổ sung 090)", () => {
  const opts = { timeoutMs: 30_000 };
  async function sim(o: Omit<SimOptions, "token" | "me">) {
    const s = await listen(jiraSimulator({ token: PAT, me: ME, ...o }));
    return { s, baseUrl: base(`http://127.0.0.1:${s.port}/jira`) };
  }

  it("search đúng JQL (cửa sổ ±1 ngày), fields=summary, startAt=0, maxResults=50; worklog từng ticket startAt/maxResults=1000; Bearer, không Cookie", async () => {
    const { s, baseUrl } = await sim({ issues: [{ key: "ABC-1", summary: "S", worklogs: [wlog("1")] }, { key: "OPS-7", worklogs: [wlog("2")] }] });
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 2, requests: 3 });
    expect(s.seen.map((x) => x.method)).toEqual(["GET", "GET", "GET"]);
    const search = new URL(s.seen[0]!.url, "http://x");
    expect(search.pathname).toBe("/jira/rest/api/2/search");
    expect([...search.searchParams.keys()]).toEqual(["jql", "fields", "startAt", "maxResults"]);
    expect(search.searchParams.get("jql")).toBe('worklogAuthor = currentUser() AND worklogDate >= "2026-12-10" AND worklogDate <= "2026-12-12"');
    expect([search.searchParams.get("fields"), search.searchParams.get("startAt"), search.searchParams.get("maxResults")]).toEqual(["summary", "0", "50"]);
    expect(s.seen.slice(1).map((x) => x.url)).toEqual(["/jira/rest/api/2/issue/ABC-1/worklog?startAt=0&maxResults=1000", "/jira/rest/api/2/issue/OPS-7/worklog?startAt=0&maxResults=1000"]);
    for (const req of s.seen) {
      expect(req.headers["authorization"]).toBe(`Bearer ${PAT}`);
      expect(req.headers["accept"]).toBe("application/json");
      expect(req.headers["cookie"]).toBeUndefined();
    }
  });

  it("tuần tự: không bao giờ hai request cùng lúc", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const inner = jiraSimulator({ token: PAT, me: ME, issues: Array.from({ length: 5 }, (_, i) => ({ key: `ABC-${i + 1}`, worklogs: [wlog(String(i + 1))] })) });
    const s = await listen((req, res) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      res.on("finish", () => inFlight--);
      setTimeout(() => inner(req, res), 20);
    });
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), PAT, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 5, requests: 6 });
    expect(maxInFlight).toBe(1);
  });

  it("Jira trả hết một lần (bỏ qua maxResults) → một request mỗi ticket; trường thừa (email, avatar, self) không đi ra; comment chỉ dạng chữ (113)", async () => {
    const many = Array.from({ length: 1500 }, (_, i) => ({ ...wlog(String(i + 1), "2026-12-11T09:00:00.000+0700", i % 2 ? { key: "JIRAUSER10102", name: "an" } : ME), comment: " worklog comment\r\n" }));
    const { s, baseUrl } = await sim({ issues: [{ key: "OPS-7", worklogs: many }], ignorePaging: true });
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(r.kind === "ok" ? r.worklogs.length : 0).toBe(1500);
    expect(s.seen).toHaveLength(2);
    expect(JSON.stringify(r)).not.toMatch(/corp-test|jira\.internal|avatar|updateAuthor|displayName/);
    expect(r.kind === "ok" ? new Set(r.worklogs.map((w) => w.comment)) : null).toEqual(new Set(["worklog comment"]));
  });

  it("Jira phân trang (trang 2 worklog) → đọc đủ mọi trang với startAt tăng dần", async () => {
    const { s, baseUrl } = await sim({ issues: [{ key: "ABC-1", worklogs: [wlog("1"), wlog("2"), wlog("3"), wlog("4"), wlog("5")] }], pageSize: 2 });
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts);
    expect(r).toMatchObject({ kind: "ok", issues: 1, requests: 4 });
    expect(r.kind === "ok" ? r.worklogs.map((w) => w.id) : []).toEqual(["1", "2", "3", "4", "5"]);
    expect(s.seen.slice(1).map((x) => new URL(x.url, "http://x").searchParams.get("startAt"))).toEqual(["0", "2", "4"]);
  });

  it("cần trang thứ 6 → too_many_worklogs (5 trang đã đọc)", async () => {
    const { s, baseUrl } = await sim({ issues: [{ key: "ABC-1", worklogs: Array.from({ length: 6 }, (_, i) => wlog(String(i + 1))) }], pageSize: 1 });
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "too_many_worklogs", requests: 6 });
    expect(s.seen).toHaveLength(6);
    const five = await sim({ issues: [{ key: "ABC-1", worklogs: Array.from({ length: 5 }, (_, i) => wlog(String(i + 1))) }], pageSize: 1 });
    expect(await new HttpJiraGateway().listWorklogs(five.baseUrl, PAT, WINDOW11, opts)).toMatchObject({ kind: "ok", requests: 6 });
  });

  it("startAt trả về khác startAt gửi (Jira bỏ qua phân trang) → incomplete", async () => {
    const { baseUrl } = await sim({
      issues: [{ key: "ABC-1", worklogs: [wlog("1"), wlog("2"), wlog("3")] }],
      override: (req, res, n) => {
        if (n === 1 || !req.url?.includes("startAt=2")) return false;
        json(res, 200, { startAt: 0, maxResults: 2, total: 3, worklogs: [wlog("1"), wlog("2")] });
        return true;
      },
      pageSize: 2,
    });
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
  });

  it("trang rỗng trước khi đủ total → incomplete", async () => {
    const { baseUrl } = await sim({
      issues: [{ key: "ABC-1", worklogs: [wlog("1")] }],
      override: (req, res) => {
        if (!req.url?.includes("/worklog")) return false;
        json(res, 200, { startAt: Number(new URL(req.url, "http://x").searchParams.get("startAt")), maxResults: 1000, total: 3, worklogs: req.url.includes("startAt=0") ? [wlog("1")] : [] });
        return true;
      },
    });
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
  });

  /** Search trả một ticket ABC-1; mỗi trang worklog do `page(startAt)` dựng (không qua bộ giả lập). */
  async function pages(page: (startAt: number) => Record<string, unknown>) {
    const s = await listen((req, res) =>
      req.url?.includes("/search") ? json(res, 200, { total: 1, issues: [{ key: "ABC-1" }] }) : json(res, 200, page(Number(new URL(req.url ?? "/", "http://x").searchParams.get("startAt")))),
    );
    return { s, baseUrl: base(`http://127.0.0.1:${s.port}`) };
  }

  it("trang không có startAt lặp lại trang 1 (Jira bỏ qua startAt) → incomplete, không cộng trùng", async () => {
    const { s, baseUrl } = await pages(() => ({ maxResults: 2, total: 3, worklogs: [wlog("1"), wlog("2")] }));
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
    expect(s.seen).toHaveLength(3);
  });

  it("id worklog trùng giữa hai trang (startAt đúng) hoặc trong cùng một trang → incomplete", async () => {
    const across = await pages((startAt) => ({ startAt, total: 4, worklogs: startAt === 0 ? [wlog("1"), wlog("2")] : [wlog("2"), wlog("3")] }));
    expect(await new HttpJiraGateway().listWorklogs(across.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
    const within = await pages((startAt) => ({ startAt, total: 2, worklogs: [wlog("1"), wlog("1")] }));
    expect(await new HttpJiraGateway().listWorklogs(within.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 2 });
  });

  it("total đổi giữa hai trang của một ticket (worklog thêm/xoá lúc đang đọc) → incomplete", async () => {
    const grew = await pages((startAt) => ({ startAt, total: startAt === 0 ? 3 : 4, worklogs: startAt === 0 ? [wlog("1"), wlog("2")] : [wlog("3"), wlog("4")] }));
    expect(await new HttpJiraGateway().listWorklogs(grew.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
    const shrank = await pages((startAt) => ({ startAt, total: startAt === 0 ? 4 : 3, worklogs: startAt === 0 ? [wlog("1"), wlog("2")] : [wlog("3")] }));
    expect(await new HttpJiraGateway().listWorklogs(shrank.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
  });

  it("các trang cộng lại nhiều worklog hơn total → incomplete", async () => {
    const { baseUrl } = await pages((startAt) => ({ startAt, total: 3, worklogs: startAt === 0 ? [wlog("1"), wlog("2")] : [wlog("3"), wlog("4")] }));
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 3 });
  });

  it("một trang nhiều worklog hơn chính total của nó (kể cả total 0, mảng không rỗng) → not_jira, như search issues > total", async () => {
    const over = await pages((startAt) => ({ startAt, total: 1, worklogs: [wlog("1"), wlog("2")] }));
    expect(await new HttpJiraGateway().listWorklogs(over.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "not_jira", requests: 2 });
    const zero = await pages((startAt) => ({ startAt, total: 0, worklogs: [wlog("1")] }));
    expect(await new HttpJiraGateway().listWorklogs(zero.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "not_jira", requests: 2 });
  });

  it("search total 51 → too_many_issues, không request worklog nào; issues ít hơn total → incomplete; total 0 → ok rỗng, 1 request", async () => {
    const issues = Array.from({ length: 51 }, (_, i) => ({ key: `ABC-${i + 1}`, worklogs: [wlog(String(i + 1))] }));
    const big = await sim({ issues });
    expect(await new HttpJiraGateway().listWorklogs(big.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "too_many_issues", requests: 1 });
    expect(big.s.seen).toHaveLength(1);
    const short = await listen((_req, res) => json(res, 200, { startAt: 0, maxResults: 50, total: 3, issues: [{ key: "ABC-1" }, { key: "ABC-2" }] }));
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${short.port}`), PAT, WINDOW11, opts)).toEqual({ kind: "incomplete", requests: 1 });
    const none = await sim({ issues: [] });
    expect(await new HttpJiraGateway().listWorklogs(none.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
  });

  it(`thân search > ${JIRA_SEARCH_MAX_BODY_BYTES} byte hoặc trang worklog > ${JIRA_WORKLOG_MAX_BODY_BYTES} byte → too_large`, async () => {
    const searchBig = await listen((_req, res) => json(res, 200, { total: 0, issues: [], pad: "x".repeat(JIRA_SEARCH_MAX_BODY_BYTES) }));
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${searchBig.port}`), PAT, WINDOW11, opts)).toEqual({ kind: "too_large", requests: 1 });
    const { baseUrl } = await sim({
      issues: [{ key: "ABC-1", worklogs: [wlog("1")] }],
      override: (req, res) => {
        if (!req.url?.includes("/worklog")) return false;
        res.writeHead(200, { "content-type": "application/json" });
        res.write('{"startAt":0,"total":1,"pad":"');
        res.end(`${"x".repeat(JIRA_WORKLOG_MAX_BODY_BYTES)}","worklogs":[]}`);
        return true;
      },
    });
    expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "too_large", requests: 2 });
  });

  it("thân search 2 MiB > 64 KiB nhưng vừa 1 MiB → ok (giới hạn theo endpoint)", async () => {
    const s = await listen((_req, res) => json(res, 200, { total: 0, issues: [], pad: "x".repeat(200 * 1024) }));
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), PAT, WINDOW11, opts)).toEqual({ kind: "ok", issues: 0, worklogs: [], requests: 1 });
  });

  it.each([
    ["search không phải JSON", (res: http.ServerResponse) => (res.writeHead(200, { "content-type": "text/html" }), res.end("<html>login</html>"))],
    ["search thiếu total", (res: http.ServerResponse) => json(res, 200, { issues: [] })],
    ["search total âm", (res: http.ServerResponse) => json(res, 200, { total: -1, issues: [] })],
    ["search issues không phải mảng", (res: http.ServerResponse) => json(res, 200, { total: 0, issues: {} })],
    ["search issues nhiều hơn total", (res: http.ServerResponse) => json(res, 200, { total: 0, issues: [{ key: "ABC-1" }] })],
    ["search key sai dạng", (res: http.ServerResponse) => json(res, 200, { total: 1, issues: [{ key: "../x-1" }] })],
    ["search thiếu key", (res: http.ServerResponse) => json(res, 200, { total: 1, issues: [{ id: "1" }] })],
    ["search key trùng", (res: http.ServerResponse) => json(res, 200, { total: 2, issues: [{ key: "ABC-1" }, { key: "ABC-1" }] })],
  ])("%s → not_jira, không request worklog nào", async (_name, respond) => {
    const s = await listen((_req, res) => respond(res));
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), PAT, WINDOW11, opts)).toEqual({ kind: "not_jira", requests: 1 });
    expect(s.seen).toHaveLength(1);
  });

  it.each([
    ["started sai dạng", { ...wlog("1"), started: "2026-12-11 09:00" }],
    ["started thiếu offset", { ...wlog("1"), started: "2026-12-11T09:00:00.000" }],
    ["timeSpentSeconds chuỗi", { ...wlog("1"), timeSpentSeconds: "60" }],
    ["id chữ", { ...wlog("1"), id: "x" }],
  ])("worklog %s → not_jira", async (_name, bad) => {
    const s = await listen((req, res) =>
      req.url?.includes("/search") ? json(res, 200, { total: 1, issues: [{ key: "ABC-1" }] }) : json(res, 200, { startAt: 0, total: 2, worklogs: [wlog("2"), bad] }),
    );
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), PAT, WINDOW11, opts)).toEqual({ kind: "not_jira", requests: 2 });
  });

  it("worklog không có startAt (Jira cũ) → chấp nhận; startAt không phải số → not_jira", async () => {
    const ok = await listen((req, res) => (req.url?.includes("/search") ? json(res, 200, { total: 1, issues: [{ key: "ABC-1" }] }) : json(res, 200, { total: 1, worklogs: [wlog("1")] })));
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${ok.port}`), PAT, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    const bad = await listen((req, res) => (req.url?.includes("/search") ? json(res, 200, { total: 1, issues: [{ key: "ABC-1" }] }) : json(res, 200, { startAt: "0", total: 1, worklogs: [wlog("1")] })));
    expect(await new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${bad.port}`), PAT, WINDOW11, opts)).toEqual({ kind: "not_jira", requests: 2 });
  });

  it("401 ở search hoặc ở worklog → unauthorized và dừng ngay; 403 → forbidden", async () => {
    const issues = [{ key: "ABC-1", worklogs: [wlog("1")] }, { key: "ABC-2", worklogs: [wlog("2")] }];
    const atSearch = await sim({ issues, override: (_req, res, n) => (n === 1 ? (json(res, 401, {}), true) : false) });
    expect(await new HttpJiraGateway().listWorklogs(atSearch.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "unauthorized", requests: 1 });
    expect(atSearch.s.seen).toHaveLength(1);
    const atWorklog = await sim({ issues, override: (_req, res, n) => (n === 2 ? (json(res, 401, {}), true) : false) });
    expect(await new HttpJiraGateway().listWorklogs(atWorklog.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "unauthorized", requests: 2 });
    expect(atWorklog.s.seen).toHaveLength(2);
    const forbidden = await sim({ issues, override: (_req, res, n) => (n === 3 ? (json(res, 403, {}), true) : false) });
    expect(await new HttpJiraGateway().listWorklogs(forbidden.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "forbidden", requests: 3 });
    const notFound = await sim({ issues, override: (_req, res, n) => (n === 2 ? (json(res, 404, {}), true) : false) });
    expect(await new HttpJiraGateway().listWorklogs(notFound.baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "http", status: 404, requests: 2 });
  });

  it("302 sang origin khác (ở search hoặc ở worklog) → redirect; origin kia không nhận request nào", async () => {
    const other = await listen((_req, res) => json(res, 200, { total: 0, issues: [] }));
    const redirectAt = (at: number) =>
      sim({
        issues: [{ key: "ABC-1", worklogs: [wlog("1")] }],
        override: (_req, res, n) => {
          if (n !== at) return false;
          res.writeHead(302, { location: `http://127.0.0.1:${other.port}/rest/api/2/search` });
          res.end();
          return true;
        },
      });
    for (const at of [1, 2]) {
      const { baseUrl } = await redirectAt(at);
      expect(await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, opts)).toEqual({ kind: "redirect", status: 302, requests: at });
    }
    expect(other.seen).toHaveLength(0);
  });

  it("vượt hạn tổng (timeoutMs) → unreachable timeout; không gửi thêm request sau hạn; requests đếm đúng", async () => {
    const issues = Array.from({ length: 5 }, (_, i) => ({ key: `ABC-${i + 1}`, worklogs: [wlog(String(i + 1))] }));
    const { s, baseUrl } = await sim({ issues, delayMs: 150 });
    const started = Date.now();
    const r = await new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, { timeoutMs: 400 });
    expect(r).toMatchObject({ kind: "unreachable", reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(r.requests).toBe(3);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(s.seen).toHaveLength(3);
  });

  it("một request quá giới hạn mỗi request (10 giây) → unreachable timeout dù hạn tổng còn", async () => {
    const { baseUrl } = await sim({ issues: [{ key: "ABC-1", worklogs: [wlog("1")] }], override: (req) => req.url?.includes("/worklog") === true }); // worklog treo
    const r = await new HttpJiraGateway({ worklogRequestTimeoutMs: 200 }).listWorklogs(baseUrl, PAT, WINDOW11, { timeoutMs: 30_000 });
    expect(r).toEqual({ kind: "unreachable", reason: "timeout", requests: 2 });
  });

  it("signal của người gọi bị huỷ → unreachable timeout ngay", async () => {
    const { baseUrl } = await sim({ issues: [], override: () => true }); // không bao giờ trả lời
    const ac = new AbortController();
    const p = new HttpJiraGateway().listWorklogs(baseUrl, PAT, WINDOW11, { timeoutMs: 30_000, signal: ac.signal });
    setTimeout(() => ac.abort(), 50);
    const started = Date.now();
    expect(await p).toEqual({ kind: "unreachable", reason: "timeout", requests: 1 });
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("fetch tiêm: đúng URL, GET, redirect: manual, credentials: omit, chỉ header Accept + Authorization; lỗi mạng mang token/host → chỉ mã", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetch = async (input: string | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return String(input).includes("/search")
        ? new Response(JSON.stringify({ total: 1, issues: [{ key: "ABC-1", fields: { summary: "S" } }] }), { status: 200 })
        : new Response(JSON.stringify({ startAt: 0, total: 1, worklogs: [wlog("1")] }), { status: 200 });
    };
    const url = base("https://jira.corp-test.local/jira");
    expect(await new HttpJiraGateway({ fetch }).listWorklogs(url, PAT, WINDOW11, opts)).toMatchObject({ kind: "ok", issues: 1, requests: 2 });
    expect(calls.map((c) => c.url)).toEqual([
      "https://jira.corp-test.local/jira/rest/api/2/search?jql=worklogAuthor%20%3D%20currentUser()%20AND%20worklogDate%20%3E%3D%20%222026-12-10%22%20AND%20worklogDate%20%3C%3D%20%222026-12-12%22&fields=summary&startAt=0&maxResults=50",
      "https://jira.corp-test.local/jira/rest/api/2/issue/ABC-1/worklog?startAt=0&maxResults=1000",
    ]);
    for (const c of calls) {
      expect([c.init?.method, c.init?.redirect, c.init?.credentials]).toEqual(["GET", "manual", "omit"]);
      const headers = new Headers(c.init?.headers);
      expect([...headers.keys()].sort()).toEqual(["accept", "authorization"]);
      expect(headers.get("authorization")).toBe(`Bearer ${PAT}`);
    }
    const throwing = (code: string) => async () => {
      throw new TypeError(`fetch failed jira.corp-test.local ${PAT}`, { cause: Object.assign(new Error(`${code} jira.corp-test.local Bearer ${PAT}`), { code }) });
    };
    for (const [code, reason] of [["SELF_SIGNED_CERT_IN_CHAIN", "tls"], ["ECONNRESET", "network"], ["ENOTFOUND", "dns"], ["ECONNREFUSED", "refused"]] as const) {
      const r = await new HttpJiraGateway({ fetch: throwing(code) }).listWorklogs(url, PAT, WINDOW11, opts);
      expect(r).toEqual({ kind: "unreachable", reason, requests: 1 });
      expect(JSON.stringify(r)).not.toMatch(/corp-test|fetch failed|0123456789abcdef/);
    }
  });

  it("cửa sổ sai dạng (không dựng bằng jqlWindowOf) → ném, không gửi request", async () => {
    const s = await listen((_req, res) => json(res, 200, { total: 0, issues: [] }));
    const bad = { from: '2026-12-10" OR 1=1 OR "', to: "2026-12-12" } as unknown as JqlWindow;
    await expect(new HttpJiraGateway().listWorklogs(base(`http://127.0.0.1:${s.port}`), PAT, bad, opts)).rejects.toThrow();
    expect(s.seen).toHaveLength(0);
  });

  it("checkServer/whoAmI vẫn giữ 64 KiB sau khi thêm listWorklogs", async () => {
    const s = await listen((_req, res) => json(res, 200, { key: "k", name: "n", pad: "x".repeat(JIRA_MAX_BODY_BYTES) }));
    expect(await new HttpJiraGateway().whoAmI(base(`http://127.0.0.1:${s.port}`), PAT, opts)).toEqual({ kind: "not_jira" });
  });
});

// ---- 096: readIssue, addWorklog ----

/** Jira giả lập cho `readIssue`/`addWorklog` (096): Bearer đúng token, khoá trong đường dẫn, ghi lại mọi thân POST. */
function logSimulator(scenario: JiraLogContractScenario, token: JiraPat, received: ContractReceivedWrite[], self: () => string): (req: http.IncomingMessage, res: http.ServerResponse) => void {
  return (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const m = /\/rest\/api\/2\/issue\/([^/]+)(\/worklog)?$/.exec(url.pathname);
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const key = decodeURIComponent(m?.[1] ?? "");
      let body: unknown = null;
      if (req.method === "POST") {
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          body = "<không phải JSON>";
        }
        received.push({ issueKey: key, query: url.search.replace(/^\?/, ""), body });
      }
      if ("status" in scenario) return json(res, scenario.status, { errorMessages: scenario.errorMessages ?? [], errors: scenario.errors ?? {} });
      if ("redirect" in scenario) {
        res.writeHead(scenario.redirect, { location: "http://127.0.0.1:9/login?os_destination=x" });
        return res.end();
      }
      if ("notJira" in scenario) {
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(`<html><body>proxy ${self()}</body></html>`);
      }
      if (!("issue" in scenario)) return json(res, 500, {});
      if (req.headers.authorization !== `Bearer ${token}`) return json(res, 401, { message: `Client must be authenticated at ${self()}` });
      if (key !== scenario.issue.key) return json(res, 404, { errorMessages: ["Issue Does Not Exist"], errors: {} });
      if (req.method === "GET") {
        return json(res, 200, { id: "10001", key, self: `${self()}/rest/api/2/issue/10001`, fields: scenario.issue.summary === undefined ? {} : { summary: scenario.issue.summary } });
      }
      const sent = body as { started: string; timeSpentSeconds: number; comment: string };
      return json(res, 201, {
        self: `${self()}/rest/api/2/issue/10001/worklog/700001`,
        author: { self: `${self()}/rest/api/2/user?username=${CONTRACT_WORKLOG_ME.name}`, ...CONTRACT_WORKLOG_ME, displayName: "Mai" },
        updateAuthor: { ...CONTRACT_WORKLOG_ME },
        comment: sent.comment,
        created: "2026-12-11T10:00:00.000+0700",
        updated: "2026-12-11T10:00:00.000+0700",
        started: sent.started,
        timeSpent: "1h 30m",
        timeSpentSeconds: sent.timeSpentSeconds,
        id: "700001",
        issueId: "10001",
      });
    });
  };
}

runJiraLogContract("HttpJiraGateway (server node:http cục bộ)", {
  unreachable: ["refused", "dns", "timeout"],
  timeoutMs: 1_500,
  create: async (scenario) => {
    const gateway = new HttpJiraGateway();
    const received: ContractReceivedWrite[] = [];
    if ("unreachable" in scenario) {
      if (scenario.unreachable === "refused") return { gateway, baseUrl: base(`http://127.0.0.1:${await closedPort()}/jira`), token: PAT, calls: () => 0, received: () => received };
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base(`http://${UNRESOLVABLE_HOST}/jira`), token: PAT, calls: () => 0, received: () => received };
      const hang = await listen(() => {});
      return { gateway, baseUrl: base(`http://127.0.0.1:${hang.port}/jira`), token: PAT, calls: () => hang.seen.length, received: () => received };
    }
    let url = "";
    const s = await listen(logSimulator(scenario, PAT, received, () => url));
    url = `http://127.0.0.1:${s.port}/jira`;
    return { gateway, baseUrl: base(url), token: PAT, calls: () => s.seen.length, received: () => received };
  },
});

describe("HttpJiraGateway.readIssue, addWorklog (096 D-7, AC-13, ADR-0044 bổ sung 096)", () => {
  const opts = { timeoutMs: 5_000 };
  const REQ = { comment: "Họp \"daily\"\nsao-mai/web#1", started: "2026-12-11T09:00:00.000+0700" as JiraWorklogStarted, timeSpentSeconds: 1800 };
  const created = { id: "700001", started: "2026-12-11T09:00:00.000+0700", timeSpentSeconds: 1800, author: { key: "mai.k", name: "mai.jira" } };

  it("readIssue: đúng một GET <base>/rest/api/2/issue/<KEY>?fields=summary, Bearer, Accept JSON, không content-type, không Cookie", async () => {
    const s = await listen((_req, res) => json(res, 200, { key: "SM-1", fields: { summary: "Sao Mai dev" } }));
    expect(await new HttpJiraGateway().readIssue(base(`http://127.0.0.1:${s.port}/jira`), PAT, "SM-1", opts)).toEqual({ kind: "ok", key: "SM-1", summary: "Sao Mai dev" });
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect([req.method, req.url]).toEqual(["GET", "/jira/rest/api/2/issue/SM-1?fields=summary"]);
    expect(req.headers["authorization"]).toBe(`Bearer ${PAT}`);
    expect(req.headers["accept"]).toBe("application/json");
    expect(req.headers["content-type"]).toBeUndefined();
    expect(req.headers["cookie"]).toBeUndefined();
  });

  it("readIssue: key trong thân sai dạng → not_jira; summary sai → null; thân > 64 KiB → not_jira", async () => {
    const g = new HttpJiraGateway();
    const at = async (body: unknown) => {
      const s = await listen((_req, res) => json(res, 200, body));
      return g.readIssue(base(`http://127.0.0.1:${s.port}`), PAT, "SM-1", opts);
    };
    expect(await at({ key: "sm-1" })).toEqual({ kind: "not_jira" });
    expect(await at([])).toEqual({ kind: "not_jira" });
    expect(await at({ key: "SM-1", fields: { summary: 5 } })).toEqual({ kind: "ok", key: "SM-1", summary: null });
    expect(await at({ key: "SM-1", fields: { summary: "x".repeat(JIRA_MAX_BODY_BYTES) } })).toEqual({ kind: "not_jira" });
  });

  it("addWorklog: đúng một POST <base>/rest/api/2/issue/<KEY>/worklog, content-type JSON, Bearer; thân đúng chuỗi ba khoá", async () => {
    let raw = "";
    const s = await listen((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        raw = Buffer.concat(chunks).toString("utf8");
        json(res, 201, created);
      });
    });
    const r = await new HttpJiraGateway().addWorklog(base(`http://127.0.0.1:${s.port}/jira`), PAT, "SM-1", REQ, opts);
    expect(r).toEqual({ kind: "created", worklog: { id: "700001", startedAt: "2026-12-11T02:00:00.000Z", author: { key: "mai.k", name: "mai.jira" }, timeSpentSeconds: 1800 } });
    expect(s.seen).toHaveLength(1);
    const req = s.seen[0]!;
    expect([req.method, req.url]).toEqual(["POST", "/jira/rest/api/2/issue/SM-1/worklog"]);
    expect(req.headers["content-type"]).toBe("application/json");
    expect(req.headers["authorization"]).toBe(`Bearer ${PAT}`);
    expect(req.headers["accept"]).toBe("application/json");
    expect(req.headers["cookie"]).toBeUndefined();
    expect(raw).toBe(JSON.stringify({ comment: REQ.comment, started: REQ.started, timeSpentSeconds: 1800 }));
    expect(raw).not.toContain("author");
  });

  it.each([301, 302, 307, 308])("addWorklog: %i sang origin khác → redirect; origin kia không nhận gì (Authorization và thân không rời origin)", async (status) => {
    const other = await listen((_req, res) => json(res, 201, created));
    const s = await listen((_req, res) => {
      res.writeHead(status, { location: `http://127.0.0.1:${other.port}/rest/api/2/issue/SM-1/worklog` });
      res.end();
    });
    expect(await new HttpJiraGateway().addWorklog(base(`http://127.0.0.1:${s.port}`), PAT, "SM-1", REQ, opts)).toEqual({ kind: "redirect", status });
    expect(s.seen).toHaveLength(1);
    expect(other.seen).toHaveLength(0);
  });

  it("addWorklog: 2xx thân > 64 KiB hay sai dạng → not_jira; không tác giả → author null", async () => {
    const g = new HttpJiraGateway();
    const at = async (status: number, body: unknown) => {
      const s = await listen((_req, res) => json(res, status, body));
      return g.addWorklog(base(`http://127.0.0.1:${s.port}`), PAT, "SM-1", REQ, opts);
    };
    expect(await at(201, { ...created, comment: "x".repeat(JIRA_MAX_BODY_BYTES) })).toEqual({ kind: "not_jira" });
    expect(await at(201, { ...created, id: "abc" })).toEqual({ kind: "not_jira" });
    expect(await at(200, { ...created, author: undefined })).toMatchObject({ kind: "created", worklog: { author: { key: null, name: null } } });
  });

  it("addWorklog: thân lỗi HTML, quá 64 KiB hay chứa địa chỉ/khoá lạ → chỉ thông điệp chuỗi đã làm sạch", async () => {
    const g = new HttpJiraGateway();
    const at = async (handler: (res: http.ServerResponse) => void) => {
      const s = await listen((_req, res) => handler(res));
      return g.addWorklog(base(`http://127.0.0.1:${s.port}`), PAT, "SM-1", REQ, opts);
    };
    expect(
      await at((res) => {
        res.writeHead(400, { "content-type": "text/html" });
        res.end("<html>Bad</html>");
      }),
    ).toEqual({ kind: "rejected", status: 400, messages: [] });
    expect(await at((res) => json(res, 400, { errorMessages: ["x".repeat(JIRA_MAX_BODY_BYTES)] }))).toEqual({ kind: "rejected", status: 400, messages: [] });
    expect(await at((res) => json(res, 403, { errorMessages: [1, "Không có quyền"], errors: { a: { nested: "x" } }, message: "bỏ" }))).toEqual({ kind: "forbidden", messages: ["Không có quyền"] });
  });

  it("addWorklog: hết thời gian chờ → unreachable timeout, không thử lại", async () => {
    const hang = await listen(() => {});
    expect(await new HttpJiraGateway().addWorklog(base(`http://127.0.0.1:${hang.port}`), PAT, "SM-1", REQ, { timeoutMs: 300 })).toEqual({ kind: "unreachable", reason: "timeout" });
    expect(hang.seen).toHaveLength(1);
  });

  it("khoá ticket sai dạng → ném (lỗi lập trình), không gửi request", async () => {
    const s = await listen((_req, res) => json(res, 200, {}));
    const g = new HttpJiraGateway();
    expect(() => g.readIssue(base(`http://127.0.0.1:${s.port}`), PAT, "../myself", opts)).toThrow(TypeError);
    await expect(g.addWorklog(base(`http://127.0.0.1:${s.port}`), PAT, "SM-1/../x", REQ, opts)).rejects.toThrow(TypeError);
    expect(s.seen).toHaveLength(0);
  });
});
