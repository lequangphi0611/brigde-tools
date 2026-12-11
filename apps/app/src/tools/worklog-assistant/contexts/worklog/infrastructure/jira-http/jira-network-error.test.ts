import { describe, expect, it } from "vitest";
import { classifyJiraNetworkError } from "./jira-network-error.ts";

const undici = (code: string) => new TypeError("fetch failed jira.corp-test.local", { cause: Object.assign(new Error(`${code} jira.corp-test.local`), { code }) });

describe("classifyJiraNetworkError (088 D-4)", () => {
  it.each([
    ["ETIMEDOUT", "timeout"],
    ["UND_ERR_CONNECT_TIMEOUT", "timeout"],
    ["UND_ERR_HEADERS_TIMEOUT", "timeout"],
    ["UND_ERR_BODY_TIMEOUT", "timeout"],
    ["ENOTFOUND", "dns"],
    ["EAI_AGAIN", "dns"],
    ["ECONNREFUSED", "refused"],
    ["SELF_SIGNED_CERT_IN_CHAIN", "tls"],
    ["DEPTH_ZERO_SELF_SIGNED_CERT", "tls"],
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "tls"],
    ["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "tls"],
    ["CERT_HAS_EXPIRED", "tls"],
    ["CERT_NOT_YET_VALID", "tls"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "tls"],
    ["ERR_SSL_WRONG_VERSION_NUMBER", "tls"],
    ["ECONNRESET", "network"],
    ["UND_ERR_SOCKET", "network"],
    ["EWEIRD", "network"],
  ])("mã %s → %s", (code, reason) => {
    expect(classifyJiraNetworkError(undici(code))).toBe(reason);
  });

  it("TimeoutError / AbortError (timeout của AbortSignal, huỷ từ người gọi) → timeout", () => {
    expect(classifyJiraNetworkError(new DOMException("The operation was aborted due to timeout", "TimeoutError"))).toBe("timeout");
    expect(classifyJiraNetworkError(new DOMException("This operation was aborted", "AbortError"))).toBe("timeout");
  });

  it("AggregateError (nhiều địa chỉ) → theo mã của lỗi con", () => {
    const agg = new TypeError("fetch failed", { cause: Object.assign(new AggregateError([Object.assign(new Error("a"), { code: "ECONNREFUSED" }), Object.assign(new Error("b"), { code: "ECONNREFUSED" })]), { code: undefined }) });
    expect(classifyJiraNetworkError(agg)).toBe("refused");
  });

  it("không phải object, không có mã, chuỗi cause vô hạn → network, không treo", () => {
    expect(classifyJiraNetworkError("boom")).toBe("network");
    expect(classifyJiraNetworkError(null)).toBe("network");
    expect(classifyJiraNetworkError(new Error("x"))).toBe("network");
    const loop: { cause?: unknown } = {};
    loop.cause = loop;
    expect(classifyJiraNetworkError(loop)).toBe("network");
  });
});
