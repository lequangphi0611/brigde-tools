import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { clientAddressOf, isLoopbackAddress, UNKNOWN_ADDRESS } from "./client-address.ts";

const env = (remoteAddress: string) => ({ incoming: { socket: { remoteAddress } } });

describe("isLoopbackAddress (029 D-6)", () => {
  it("127.0.0.0/8, ::1, ::ffff:127.x là máy server", () => {
    for (const a of ["127.0.0.1", "127.1.2.3", "::1", "::ffff:127.0.0.1", "::FFFF:127.0.0.1"]) expect(isLoopbackAddress(a), a).toBe(true);
  });
  it("địa chỉ khác, rác, 127 giả không phải", () => {
    for (const a of ["192.168.1.20", "10.0.0.1", "::2", "unknown", "", "127.0.0.1.evil", "127.0.0.300", "1127.0.0.1", "::ffff:10.0.0.1", "localhost"]) expect(isLoopbackAddress(a), a).toBe(false);
  });
});

describe("clientAddressOf (029 D-6)", () => {
  const app = new Hono();
  app.get("/", (c) => c.text(clientAddressOf(c)));

  it("lấy từ socket, bỏ qua Host, X-Forwarded-For, Forwarded, X-Real-IP", async () => {
    const res = await app.request("/", { headers: { host: "localhost", "x-forwarded-for": "127.0.0.1", forwarded: "for=127.0.0.1", "x-real-ip": "127.0.0.1" } }, env("192.168.1.20"));
    expect(await res.text()).toBe("192.168.1.20");
  });
  it("không có thông tin socket (app.request không truyền env) → unknown, không ném", async () => {
    expect(await (await app.request("/")).text()).toBe(UNKNOWN_ADDRESS);
  });
});
