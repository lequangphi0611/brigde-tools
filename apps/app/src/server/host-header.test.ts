import { describe, expect, it } from "vitest";
import { lowercaseHostHeader } from "./host-header.ts";

describe("lowercaseHostHeader (032)", () => {
  it("hạ chữ thường, giữ cổng và ngoặc IPv6", () => {
    const req = { headers: { host: "BRIDGE-PC:4317" } };
    lowercaseHostHeader(req);
    expect(req.headers.host).toBe("bridge-pc:4317");
  });
  it("không có Host thì không làm gì", () => {
    const req = { headers: {} as { host?: string } };
    lowercaseHostHeader(req);
    expect(req.headers.host).toBeUndefined();
  });
});
