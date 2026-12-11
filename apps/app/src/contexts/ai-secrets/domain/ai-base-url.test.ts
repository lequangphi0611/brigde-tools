import { describe, expect, it } from "vitest";
import { maskAiBaseUrl, parseAiBaseUrl } from "./ai-base-url.ts";

describe("067 AC-2 parseAiBaseUrl: chuẩn hoá và dạng che", () => {
  it("bỏ khoảng trắng và `/` cuối", () => {
    expect(parseAiBaseUrl("  https://litellm.corp-test.local/  ")).toEqual({ ok: true, url: "https://litellm.corp-test.local" });
  });
  it("giữ path, cổng; host chữ hoa hạ chữ thường", () => {
    expect(parseAiBaseUrl("https://LiteLLM.Corp:8443/litellm/")).toEqual({ ok: true, url: "https://litellm.corp:8443/litellm" });
  });
  it("maskAiBaseUrl: 2 ký tự đầu + … + 2 ký tự cuối của host, không cổng/path", () => {
    expect(maskAiBaseUrl("https://litellm.corp-test.local")).toBe("https://li…al");
    expect(maskAiBaseUrl("https://litellm.corp-test.local:8443/litellm")).toBe("https://li…al");
  });
  it("host ngắn hơn 8 ký tự: không hiện gì của host", () => {
    expect(maskAiBaseUrl("https://abc.io")).toBe("https://…");
    expect(maskAiBaseUrl("https://abcdefgh")).toBe("https://ab…gh");
  });
});

describe("067 AC-3 parseAiBaseUrl: lý do từ chối", () => {
  const cases: Array<[string, string, string]> = [
    ["rỗng", "", "empty"],
    ["chỉ khoảng trắng", "   ", "empty"],
    ["http", "http://litellm.corp-test.local", "not_https"],
    ["không scheme", "litellm.corp-test.local", "not_absolute"],
    ["đường dẫn", "/v1/messages", "not_absolute"],
    ["scheme không host", "mailto:a@b.c", "not_absolute"],
    ["user:pass", "https://u:p@litellm.corp-test.local", "has_credentials"],
    ["chỉ user", "https://u@litellm.corp-test.local", "has_credentials"],
    ["query", "https://litellm.corp-test.local/?a=1", "has_query"],
    ["fragment", "https://litellm.corp-test.local/#x", "has_fragment"],
    ["/v1", "https://litellm.corp-test.local/v1", "v1_suffix"],
    ["/v1/", "https://litellm.corp-test.local/v1/", "v1_suffix"],
    ["path/v1", "https://litellm.corp-test.local/litellm/v1", "v1_suffix"],
    ["quá dài", `https://${"a".repeat(2050)}`, "too_long"],
  ];
  it.each(cases)("%s → %s", (_name, input, reason) => {
    expect(parseAiBaseUrl(input)).toEqual({ ok: false, reason });
  });

  it("thứ tự kiểm: too_long trước has_query, has_query trước not_https", () => {
    expect(parseAiBaseUrl(`http://x/${"a".repeat(2050)}?q`)).toEqual({ ok: false, reason: "too_long" });
    expect(parseAiBaseUrl("http://x?q#f")).toEqual({ ok: false, reason: "has_query" });
  });
  it("/v1x và /v10 không bị coi là v1_suffix", () => {
    expect(parseAiBaseUrl("https://h.example/v10").ok).toBe(true);
    expect(parseAiBaseUrl("https://h.example/api-v1").ok).toBe(true);
  });
});
