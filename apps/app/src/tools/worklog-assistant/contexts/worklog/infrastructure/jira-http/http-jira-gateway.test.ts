import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { JiraBaseUrl, JiraServerProbe } from "../../../../shared/ports/jira-gateway.port.ts";
import { runJiraGatewayContract, type JiraContractScenario } from "../../../../shared/ports/testing/jira-gateway.contract.ts";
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
