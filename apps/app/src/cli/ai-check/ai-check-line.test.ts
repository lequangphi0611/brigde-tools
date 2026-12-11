import { describe, expect, it } from "vitest";
import { aiCheckLine, argsFailLine, causeOf, envSeen, hintLine, levelOf, storageFailLine, type AiCheckLineInput } from "./ai-check-line.ts";

const base: Omit<AiCheckLineInput, "result"> = {
  provider: "claude-cli",
  ms: 12.4,
  hash: "1a2b3c4d",
  env: { tlsEnv: "none", proxyEnv: "none", systemCa: false },
  data: "LOCALAPPDATA",
};
const TAIL = "ms=12 hash=1a2b3c4d tlsEnv=none proxyEnv=none systemCa=no data=LOCALAPPDATA";

describe("aiCheckLine (072, D-6)", () => {
  it("OK / WARN theo listed", () => {
    expect(aiCheckLine({ ...base, result: { api: "ok", listed: true, models: 3 } })).toBe(`ai-check OK provider=claude-cli api=ok listed=yes models=3 ${TAIL}`);
    expect(aiCheckLine({ ...base, provider: "anthropic-api", result: { api: "ok", listed: false, models: 1 } })).toBe(
      `ai-check WARN provider=anthropic-api api=ok listed=no models=1 ${TAIL}`,
    );
  });
  it("SKIP khi chưa đặt; FAIL khi cần nhập lại", () => {
    expect(aiCheckLine({ ...base, hash: null, result: { api: "not_configured", reason: "base_url_not_set" } })).toBe(
      "ai-check SKIP provider=claude-cli api=not_configured reason=base_url_not_set ms=12 hash=- tlsEnv=none proxyEnv=none systemCa=no data=LOCALAPPDATA",
    );
    expect(levelOf({ api: "not_configured", reason: "key_not_set" })).toBe("SKIP");
    expect(levelOf({ api: "not_configured", reason: "key_needs_reentry" })).toBe("FAIL");
    expect(aiCheckLine({ ...base, result: { api: "not_configured", reason: "base_url_needs_reentry" } })).toBe(
      `ai-check FAIL provider=claude-cli api=not_configured reason=base_url_needs_reentry ${TAIL}`,
    );
  });
  it("FAIL theo HTTP, bad_response, unreachable có cause", () => {
    expect(aiCheckLine({ ...base, result: { api: "key_rejected", status: 401 } })).toBe(`ai-check FAIL provider=claude-cli api=key_rejected status=401 ${TAIL}`);
    expect(aiCheckLine({ ...base, result: { api: "bad_response" } })).toBe(`ai-check FAIL provider=claude-cli api=bad_response ${TAIL}`);
    expect(aiCheckLine({ ...base, result: { api: "unreachable", network: "tls_untrusted", cause: "SELF_SIGNED_CERT_IN_CHAIN" } })).toBe(
      `ai-check FAIL provider=claude-cli api=unreachable network=tls_untrusted cause=SELF_SIGNED_CERT_IN_CHAIN ${TAIL}`,
    );
  });
  it("cause: null → none, lạ → other; hash lạ → -", () => {
    expect(causeOf(null)).toBe("none");
    expect(causeOf("other")).toBe("other");
    expect(causeOf("ECONNRESET")).toBe("ECONNRESET");
    expect(causeOf("https://x.local/a")).toBe("other");
    expect(aiCheckLine({ ...base, hash: "https://x", result: { api: "bad_response" } })).toContain(" hash=- ");
  });
  it("envSeen: chỉ tên biến, không giá trị; --use-system-ca qua execArgv hoặc NODE_OPTIONS", () => {
    const seen = envSeen({ NODE_EXTRA_CA_CERTS: "C:\\ca\\corp.pem", https_proxy: "http://proxy.corp:8080", NODE_USE_ENV_PROXY: "1", PATH: "/bin" }, []);
    expect(seen).toEqual({ tlsEnv: "NODE_EXTRA_CA_CERTS", proxyEnv: "HTTPS_PROXY,NODE_USE_ENV_PROXY", systemCa: false });
    expect(envSeen({}, ["--use-system-ca"]).systemCa).toBe(true);
    expect(envSeen({ NODE_OPTIONS: "--max-old-space-size=4096 --use-system-ca" }, []).systemCa).toBe(true);
    expect(envSeen({}, [])).toEqual({ tlsEnv: "none", proxyEnv: "none", systemCa: false });
  });
  it("dòng phụ", () => {
    expect(hintLine("Khong phan giai duoc host: kiem ten host, VPN")).toBe("ai-check hint Khong phan giai duoc host: kiem ten host, VPN");
    expect(storageFailLine("db_missing", "APP_DATA_DIR")).toBe("ai-check FAIL storage:db_missing data=APP_DATA_DIR");
    expect(argsFailLine("bad_args")).toBe("ai-check FAIL bad_args");
    expect(argsFailLine("data_dir_invalid", "APP_DATA_DIR")).toBe("ai-check FAIL data_dir_invalid data=APP_DATA_DIR");
  });
});
