import { describe, expect, it } from "vitest";
import { APIConnectionError, APIConnectionTimeoutError } from "@anthropic-ai/sdk";
import { NETWORK_HINTS, classifyNetworkError } from "./network-error.ts";

const undici = (code: string) => new TypeError("fetch failed", { cause: Object.assign(new Error("boom host.noibo.example"), { code }) });

describe("classifyNetworkError (AC-10)", () => {
  it.each([
    ["SELF_SIGNED_CERT_IN_CHAIN", "tls_untrusted"],
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls_untrusted"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "tls_hostname"],
    ["CERT_HAS_EXPIRED", "tls_expired"],
    ["ENOTFOUND", "dns"],
    ["ECONNREFUSED", "refused"],
    ["ECONNRESET", "reset"],
    ["ETIMEDOUT", "timeout"],
    ["UND_ERR_CONNECT_TIMEOUT", "timeout"],
  ])("%s -> %s", (code, kind) => {
    expect(classifyNetworkError(undici(code))).toEqual({ kind, cause: code });
  });

  it("mã lạ khớp mẫu -> network kèm cause; không khớp mẫu -> cause=other", () => {
    expect(classifyNetworkError(undici("EWEIRD"))).toEqual({ kind: "network", cause: "EWEIRD" });
    expect(classifyNetworkError(undici("weird code!"))).toEqual({ kind: "network", cause: "other" });
    expect(classifyNetworkError(new Error("x"))).toEqual({ kind: "network", cause: "other" });
    expect(classifyNetworkError("string")).toEqual({ kind: "network", cause: "other" });
  });

  it("lỗi hết giờ của SDK -> timeout", () => {
    expect(classifyNetworkError(new APIConnectionTimeoutError()).kind).toBe("timeout");
  });

  it("APIConnectionError bọc lỗi undici: lấy mã từ cause", () => {
    const e = new APIConnectionError({ cause: undici("ENOTFOUND") });
    expect(classifyNetworkError(e)).toEqual({ kind: "dns", cause: "ENOTFOUND" });
  });

  it("cause lồng tới tầng thứ 3 vẫn tìm thấy; quá 5 tầng thì bỏ", () => {
    const wrap = (inner: unknown) => new Error("w", { cause: inner });
    const leaf = Object.assign(new Error("x"), { code: "ECONNREFUSED" });
    expect(classifyNetworkError(wrap(wrap(wrap(leaf)))).kind).toBe("refused");
    expect(classifyNetworkError(wrap(wrap(wrap(wrap(wrap(leaf)))))).kind).toBe("network");
  });

  it("gợi ý cố định, không chứa URL", () => {
    for (const hint of Object.values(NETWORK_HINTS)) expect(hint).not.toMatch(/https?:\/\//);
    expect(NETWORK_HINTS.tls_untrusted).toContain("NODE_EXTRA_CA_CERTS");
    expect(NETWORK_HINTS.timeout).toContain("NODE_USE_ENV_PROXY");
  });
});
