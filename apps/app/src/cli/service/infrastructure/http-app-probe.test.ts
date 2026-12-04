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
