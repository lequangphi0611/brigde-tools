import { describe, expect, it } from "vitest";
import { classifySlackNetworkError } from "./slack-network-error.ts";

describe("phân loại lỗi mạng Slack (170 AC-6)", () => {
  const err = (code: string): Error => Object.assign(new Error("fetch failed: secret-host"), { cause: Object.assign(new Error("x"), { code }) });

  it("theo mã trong cause", () => {
    expect(classifySlackNetworkError(err("ENOTFOUND"))).toBe("dns");
    expect(classifySlackNetworkError(err("ECONNREFUSED"))).toBe("refused");
    expect(classifySlackNetworkError(err("ECONNRESET"))).toBe("reset");
    expect(classifySlackNetworkError(err("UNABLE_TO_GET_ISSUER_CERT_LOCALLY"))).toBe("tls");
    expect(classifySlackNetworkError(Object.assign(new Error("t"), { name: "TimeoutError" }))).toBe("timeout");
  });

  it("proxy từ chối đường hầm thành proxy, không phải timeout", () => {
    const e = new TypeError("fetch failed", {
      cause: Object.assign(new Error("Request was cancelled."), { cause: Object.assign(new Error("Proxy response (403) !== 200 when HTTP Tunneling"), { name: "AbortError", code: "UND_ERR_ABORTED" }) }),
    });
    expect(classifySlackNetworkError(e)).toBe("proxy");
  });

  it("không nhận ra thì network", () => {
    expect(classifySlackNetworkError(new Error("lạ"))).toBe("network");
    expect(classifySlackNetworkError("chuỗi")).toBe("network");
  });
});
