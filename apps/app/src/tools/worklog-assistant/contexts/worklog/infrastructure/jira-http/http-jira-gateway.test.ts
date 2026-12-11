import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraPat, JiraServerProbe } from "../../../../shared/ports/jira-gateway.port.ts";
import { runJiraGatewayContract, runJiraWhoAmIContract, type JiraContractScenario, type JiraMyselfContractScenario } from "../../../../shared/ports/testing/jira-gateway.contract.ts";
import { parseJiraBaseUrl } from "../../domain/jira-base-url.ts";
import { HttpJiraGateway, JIRA_MAX_BODY_BYTES } from "./http-jira-gateway.ts";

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
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base("http://jira.nonexistent.invalid/jira"), calls: () => 0 };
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
    expect(await g.checkServer(base("http://jira.nonexistent.invalid"), opts)).toEqual({ kind: "unreachable", reason: "dns" });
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
      if (scenario.unreachable === "dns") return { gateway, baseUrl: base("http://jira.nonexistent.invalid/jira"), token: PAT, calls: () => 0 };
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
