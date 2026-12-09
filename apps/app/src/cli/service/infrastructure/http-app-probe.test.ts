import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { HttpAppProbe } from "./http-app-probe.ts";

let server: http.Server | undefined;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())).then(() => (server = undefined)));

async function listen(handler: http.RequestListener): Promise<number> {
  server = http.createServer(handler);
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return (server.address() as AddressInfo).port;
}

/** Server giả theo đường dẫn; đường không khai → 404 HTML. */
const routes = (table: Record<string, string>, seen: string[] = []): http.RequestListener => (req, res) => {
  seen.push(req.url ?? "");
  const body = table[req.url ?? ""];
  if (body === undefined) return void res.writeHead(404).end("<html>404</html>");
  res.setHeader("content-type", "application/json").end(body);
};

describe("HttpAppProbe 029 AC-16 (CLI mới)", () => {
  it("app 029: /api/health có app=bridge-tools → app, chỉ một lần gọi; buildVersion đọc /api/health", async () => {
    const seen: string[] = [];
    const port = await listen(routes({ "/api/health": '{"ok":true,"app":"bridge-tools","build":{"version":"20261208-100000","commit":null}}' }, seen));
    const probe = new HttpAppProbe();
    expect(await probe.responds(port, 1000)).toBe("app");
    expect(seen).toEqual(["/api/health"]);
    expect(await probe.buildVersion(port)).toBe("20261208-100000");
  });

  it("app trước 029 (health chỉ {ok:true}, có /api/status*): responds lùi về summary, buildVersion lùi về /api/status", async () => {
    const seen: string[] = [];
    const port = await listen(routes({ "/api/health": '{"ok":true}', "/api/status/summary": '{"problems":[]}', "/api/status": '{"build":{"version":"20261204-030000","commit":null}}' }, seen));
    const probe = new HttpAppProbe();
    expect(await probe.responds(port, 1000)).toBe("app");
    expect(await probe.buildVersion(port)).toBe("20261204-030000");
    expect(seen).toEqual(["/api/health", "/api/status/summary", "/api/health", "/api/status"]);
  });

  it("app trước 029 không có /api/health (404): vẫn app qua summary", async () => {
    const port = await listen(routes({ "/api/status/summary": '{"problems":[]}' }));
    expect(await new HttpAppProbe().responds(port, 1000)).toBe("app");
  });

  it("server khác: health ok nhưng không phải bridge-tools và không có summary → other", async () => {
    const port = await listen(routes({ "/api/health": '{"ok":true,"app":"khac"}' }));
    expect(await new HttpAppProbe().responds(port, 1000)).toBe("other");
  });

  it("health thiếu build.version và /api/status 401 → buildVersion null", async () => {
    const port = await listen(routes({ "/api/health": '{"ok":true,"app":"bridge-tools"}', "/api/status": '{"error":"unauthenticated"}' }));
    expect(await new HttpAppProbe().buildVersion(port)).toBeNull();
  });
});

describe("HttpAppProbe", () => {
  it("JSON có problems -> app, gọi đúng đường dẫn", async () => {
    let seen = "";
    const port = await listen((req, res) => {
      seen = `${req.url} ${req.headers.host}`;
      res.setHeader("content-type", "application/json").end('{"problems":[]}');
    });
    expect(await new HttpAppProbe().responds(port, 1000)).toBe("app");
    expect(seen).toBe(`/api/status/summary 127.0.0.1:${port}`);
  });

  it("server khác (HTML, JSON không có problems, 404) -> other", async () => {
    let body = "<html></html>";
    const port = await listen((_req, res) => res.end(body));
    const probe = new HttpAppProbe();
    expect(await probe.responds(port, 1000)).toBe("other");
    body = '{"ok":true}';
    expect(await probe.responds(port, 1000)).toBe("other");
  });

  it("cổng đóng -> none; treo quá hạn -> none", async () => {
    const port = await listen(() => {});
    expect(await new HttpAppProbe().responds(port, 150)).toBe("none");
    await new Promise<void>((r) => server!.close(() => r()));
    server = undefined;
    expect(await new HttpAppProbe().responds(port, 500)).toBe("none");
  });
});

describe("HttpAppProbe.buildVersion", () => {
  it("đọc build.version từ /api/status với Host đúng", async () => {
    let seen = "";
    const port = await listen((req, res) => {
      if (req.url === "/api/status") seen = `${req.url} ${req.headers.host}`;
      res.setHeader("content-type", "application/json").end(req.url === "/api/status" ? '{"build":{"version":"20261204-030000","commit":null}}' : "{}");
    });
    expect(await new HttpAppProbe().buildVersion(port)).toBe("20261204-030000");
    expect(seen).toBe(`/api/status 127.0.0.1:${port}`);
  });
  it("thiếu trường, JSON hỏng, cổng đóng -> null", async () => {
    let body = '{"build":{}}';
    const port = await listen((_req, res) => res.end(body));
    const probe = new HttpAppProbe();
    expect(await probe.buildVersion(port)).toBeNull();
    body = "<html>";
    expect(await probe.buildVersion(port)).toBeNull();
    await new Promise<void>((r) => server!.close(() => r()));
    server = undefined;
    expect(await probe.buildVersion(port)).toBeNull();
  });
});
