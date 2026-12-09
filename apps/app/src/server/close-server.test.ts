import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { closeHttpServer } from "./close-server.ts";

describe("closeHttpServer (052)", () => {
  it("đóng server, gọi closeIdleConnections sau close", () => {
    const calls: string[] = [];
    closeHttpServer({ close: () => void calls.push("close"), closeIdleConnections: () => void calls.push("idle") });
    expect(calls).toEqual(["close", "idle"]);
  });

  it("thiếu closeIdleConnections vẫn đóng được", () => {
    let closed = false;
    closeHttpServer({ close: () => void (closed = true) });
    expect(closed).toBe(true);
  });

  it("server thật: kết nối keep-alive nhàn rỗi không giữ server mở", async () => {
    const server: Server = createServer((_req, res) => res.end("ok"));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/`, { headers: { connection: "keep-alive" } });
    await res.text(); // socket quay về pool keep-alive của client
    const closed = new Promise<void>((r) => server.once("close", r));
    closeHttpServer(server);
    await Promise.race([closed, new Promise((_, rej) => setTimeout(() => rej(new Error("server.close() treo")), 2000))]);
    expect(server.listening).toBe(false);
  });
});
