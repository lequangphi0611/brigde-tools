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
      seen = `${req.url} ${req.headers.host}`;
      res.setHeader("content-type", "application/json").end('{"build":{"version":"20261204-030000","commit":null}}');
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
