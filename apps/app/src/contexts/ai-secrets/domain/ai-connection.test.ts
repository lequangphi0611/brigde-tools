import { describe, expect, it } from "vitest";
import { GATEWAY_UNREACHABLE, MAX_MODEL_SUGGESTIONS, aiConnectionResultOf, gatewayModelSuggestions, isModelListed, type GatewayModelsOutcome } from "./ai-connection.ts";

describe("068 AC-18 aiConnectionResultOf (bảng D-3)", () => {
  it("ok giữ ids gốc", () => {
    expect(aiConnectionResultOf({ kind: "ok", ids: ["b", "a", "b"] })).toEqual({ result: "ok", ids: ["b", "a", "b"] });
  });

  it.each<[number, string]>([
    [200, "bad_response"],
    [204, "bad_response"],
    [301, "bad_response"],
    [302, "bad_response"],
    [307, "bad_response"],
    [400, "gateway_error"],
    [401, "key_rejected"],
    [403, "access_denied"],
    [404, "not_found"],
    [405, "not_found"],
    [408, "gateway_error"],
    [429, "rate_limited"],
    [500, "gateway_error"],
    [502, "gateway_error"],
    [503, "gateway_error"],
    [599, "gateway_error"],
  ])("http %i → %s", (status, result) => {
    const r = aiConnectionResultOf({ kind: "http", status });
    expect(r.result).toBe(result);
    if (result !== "bad_response") expect(r).toEqual({ result, status });
    else expect(r).toEqual({ result });
  });

  it("bad_response → bad_response", () => {
    expect(aiConnectionResultOf({ kind: "bad_response" })).toEqual({ result: "bad_response" });
  });

  it("mọi NetworkFailureKind → unreachable + reason", () => {
    expect(GATEWAY_UNREACHABLE).toEqual(["tls_untrusted", "tls_hostname", "tls_expired", "dns", "refused", "reset", "timeout", "network"]);
    for (const reason of GATEWAY_UNREACHABLE) {
      expect(aiConnectionResultOf({ kind: "unreachable", reason, cause: "ECONNRESET" } satisfies GatewayModelsOutcome)).toEqual({ result: "unreachable", reason });
    }
  });
});

describe("068 AC-18/AC-6 gatewayModelSuggestions (D-4)", () => {
  it("gộp trùng, sắp theo code point, không lọc claude-*", () => {
    expect(gatewayModelSuggestions(["corp/Fast-Alias@2", "claude-sonnet-x", "gpt-4o", "corp/Fast-Alias@2"])).toEqual({
      models: ["claude-sonnet-x", "corp/Fast-Alias@2", "gpt-4o"],
      truncated: false,
      total: 3,
    });
  });

  it("phân biệt hoa thường, sắp theo code point (hoa trước thường), không theo locale", () => {
    expect(gatewayModelSuggestions(["b", "B", "a", "A", "é", "z"]).models).toEqual(["A", "B", "a", "b", "z", "é"]);
  });

  it("code point ngoài BMP xếp sau U+E000–U+FFFF (khác thứ tự UTF-16)", () => {
    expect(gatewayModelSuggestions(["m-\u{1F600}", "m-！"]).models).toEqual(["m-！", "m-\u{1F600}"]);
  });

  it("bỏ id không phải chuỗi, rỗng, có khoảng trắng đầu/cuối, có ký tự điều khiển, dài hơn 200 code point", () => {
    const ok200 = "é".repeat(200);
    const r = gatewayModelSuggestions([5, null, {}, "", "   ", " lead", "trail ", "tab\tin", "nl\nin", "c1\u0085x", "a".repeat(201), ok200, "giữa có khoảng trắng"]);
    expect(r.models).toEqual(["giữa có khoảng trắng", ok200]);
    expect(r.total).toBe(2);
  });

  it("501 id hợp lệ → 500 đầu + truncated", () => {
    const ids = Array.from({ length: 501 }, (_, i) => `m-${String(i).padStart(3, "0")}`);
    const r = gatewayModelSuggestions([...ids].reverse());
    expect(MAX_MODEL_SUGGESTIONS).toBe(500);
    expect(r.models).toHaveLength(500);
    expect(r.models[0]).toBe("m-000");
    expect(r.models[499]).toBe("m-499");
    expect(r.truncated).toBe(true);
    expect(r.total).toBe(501);
  });

  it("đúng 500 → không truncated; 0 id hợp lệ → rỗng", () => {
    expect(gatewayModelSuggestions(Array.from({ length: 500 }, (_, i) => `m${i}`)).truncated).toBe(false);
    expect(gatewayModelSuggestions([" x", ""])).toEqual({ models: [], truncated: false, total: 0 });
  });
});

describe("068 AC-18 isModelListed", () => {
  it("so nguyên văn, phân biệt hoa thường, với ids gốc", () => {
    expect(isModelListed("corp/Fast-Alias@2", ["x", "corp/Fast-Alias@2"])).toBe(true);
    expect(isModelListed("corp/fast-alias@2", ["corp/Fast-Alias@2"])).toBe(false);
    expect(isModelListed("m", [])).toBe(false);
  });
});
