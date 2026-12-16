import { describe, expect, it } from "vitest";
import type { AiApiCheckDto, EnvironmentDto } from "./api.ts";
import {
  aiApiBadge,
  aiApiData,
  aiApiProblem,
  aiApiState,
  aiProviderName,
  claudeBadge,
  claudeProblemTone,
  claudeUnused,
  DIAGNOSE_SCHEDULER_COMMAND,
  engineLeadFor,
  engineNoteFor,
  engineProviderLabel,
  showAiApi,
} from "./status-labels.ts";

/** Logic thuần của trang Tình trạng biết provider (072): state/thuộc tính khối API, copy theo mã, Claude CLI khi dùng API, "Lần gọi model cuối". */

const env = (over: Partial<EnvironmentDto> = {}): EnvironmentDto => ({
  state: "done",
  checkedAt: "2026-12-01T03:00:00Z",
  ghHost: "ghes.example",
  github: null,
  claudeCli: { status: "ok", version: "1" },
  claudeCliConfigPath: "/c.json",
  aiProvider: "anthropic-api",
  aiApi: null,
  aiCheckedProvider: null,
  ...over,
});
const checkedApi = (aiApi: AiApiCheckDto, over: Partial<EnvironmentDto> = {}) => env({ aiApi, aiCheckedProvider: "anthropic-api", ...over });
const SECRET_LIKE = /https?:|litellm\.|sk-|claude-[a-z0-9]/i;

describe("khối API (LiteLLM): hiện và state", () => {
  it("chỉ hiện khi provider hiện tại là API", () => {
    expect(showAiApi(env())).toBe(true);
    expect(showAiApi(env({ aiProvider: "claude-cli" }))).toBe(false);
  });
  it("never: chưa kiểm, hoặc lần kiểm cuối là Claude CLI", () => {
    expect(aiApiState(env({ state: "never", checkedAt: null }))).toBe("never");
    expect(aiApiState(env({ aiCheckedProvider: "claude-cli" }))).toBe("never");
    expect(aiApiData(env({ aiCheckedProvider: "claude-cli" }))).toEqual({ "data-state": "never" });
  });
  it("checking: đang kiểm mà chưa có kết quả API; có kết quả cũ thì giữ kết quả cũ", () => {
    expect(aiApiState(env({ state: "checking", aiCheckedProvider: "claude-cli" }))).toBe("checking");
    expect(aiApiState(checkedApi({ status: "ok", modelListed: true }, { state: "checking" }))).toBe("ok");
  });
  it("ok (kể cả modelListed false) và fail", () => {
    expect(aiApiState(checkedApi({ status: "ok", modelListed: false }))).toBe("ok");
    expect(aiApiState(checkedApi({ status: "not_configured", reason: "key_not_set" }))).toBe("fail");
    expect(aiApiState(checkedApi({ status: "fail", result: "bad_response" }))).toBe("fail");
  });
  it("provider hiện tại Claude CLI: không dùng kết quả API cũ", () => {
    expect(aiApiState(checkedApi({ status: "fail", result: "bad_response" }, { aiProvider: "claude-cli" }))).toBe("never");
  });
  it("huy hiệu theo state", () => {
    expect(aiApiBadge("never")).toEqual({ tone: "neutral", label: "Chưa kiểm" });
    expect(aiApiBadge("checking")).toEqual({ tone: "neutral", label: "Đang kiểm…" });
    expect(aiApiBadge("ok")).toEqual({ tone: "ok", label: "Kết nối được" });
    expect(aiApiBadge("fail")).toEqual({ tone: "failed", label: "Lỗi" });
  });
});

describe("aiApiData", () => {
  it("ok: chỉ data-state", () => {
    expect(aiApiData(checkedApi({ status: "ok", modelListed: true }))).toEqual({ "data-state": "ok" });
  });
  it("fail theo mã: result + reason | http-status | network", () => {
    expect(aiApiData(checkedApi({ status: "not_configured", reason: "base_url_needs_reentry" }))).toEqual({
      "data-state": "fail",
      "data-result": "not_configured",
      "data-reason": "base_url_needs_reentry",
    });
    expect(aiApiData(checkedApi({ status: "fail", result: "key_rejected", httpStatus: 401 }))).toEqual({
      "data-state": "fail",
      "data-result": "key_rejected",
      "data-http-status": "401",
    });
    expect(aiApiData(checkedApi({ status: "fail", result: "unreachable", network: "dns" }))).toEqual({
      "data-state": "fail",
      "data-result": "unreachable",
      "data-network": "dns",
    });
    expect(aiApiData(checkedApi({ status: "fail", result: "bad_response" }))).toEqual({ "data-state": "fail", "data-result": "bad_response" });
  });
});

describe("aiApiProblem: copy theo mã", () => {
  it("not_configured: câu theo lý do, gợi ý có link Cài đặt AI", () => {
    const p = aiApiProblem({ status: "not_configured", reason: "base_url_needs_reentry" });
    expect(p.sentence).toBe("Base URL đã lưu không giải mã được, cần nhập lại");
    expect(p.hint.text).toContain("Job dịch đang chờ, không tính vào số lần thử.");
    expect(p.hint.settingsLink).toBe(true);
    expect(aiApiProblem({ status: "not_configured", reason: "key_not_set" }).sentence).toBe("Key của app chưa được lưu");
  });
  it("HTTP: số HTTP thật trong câu, link Cài đặt AI khi do key/base URL", () => {
    expect(aiApiProblem({ status: "fail", result: "key_rejected", httpStatus: 401 })).toMatchObject({ sentence: "Key bị từ chối (401)", hint: { settingsLink: true } });
    expect(aiApiProblem({ status: "fail", result: "access_denied", httpStatus: 403 })).toMatchObject({ sentence: "Không có quyền (403)", hint: { settingsLink: true } });
    expect(aiApiProblem({ status: "fail", result: "not_found", httpStatus: 404 }).sentence).toBe("Không tìm thấy API của LiteLLM (404)");
    expect(aiApiProblem({ status: "fail", result: "rate_limited", httpStatus: 429 }).hint.settingsLink).toBeUndefined();
    expect(aiApiProblem({ status: "fail", result: "gateway_error", httpStatus: 502 }).sentence).toBe("LiteLLM trả lỗi (HTTP 502)");
    expect(aiApiProblem({ status: "fail", result: "bad_response" })).toMatchObject({ sentence: "Địa chỉ không trả về danh sách model của LiteLLM", hint: { settingsLink: true } });
  });
  it("unreachable: câu đầu theo network, câu setx chỉ với biến CA/proxy, luôn có lệnh diagnose --scheduler", () => {
    const tls = aiApiProblem({ status: "fail", result: "unreachable", network: "tls_untrusted" });
    expect(tls.sentence).toBe("Không kết nối được tới LiteLLM");
    expect(tls.hint.text).toContain("`NODE_EXTRA_CA_CERTS`");
    expect(tls.hint.text).toContain("Đặt biến ở mức user (`setx`)");
    expect(tls.hint.command).toBe(DIAGNOSE_SCHEDULER_COMMAND);
    expect(tls.hint.commandLead).toContain("`[sched] ai-check`");
    for (const n of ["tls_untrusted", "reset", "timeout", "network"]) {
      expect(aiApiProblem({ status: "fail", result: "unreachable", network: n }).hint.text, n).toContain("setx");
    }
    for (const n of ["tls_hostname", "tls_expired", "dns", "refused"]) {
      const p = aiApiProblem({ status: "fail", result: "unreachable", network: n });
      expect(p.hint.text, n).not.toContain("setx");
      expect(p.hint.command, n).toBe(DIAGNOSE_SCHEDULER_COMMAND);
    }
    expect(aiApiProblem({ status: "fail", result: "unreachable", network: "dns" }).hint.text).toContain("VPN");
    expect(aiApiProblem({ status: "fail", result: "unreachable", network: "timeout" }).hint.text).toContain("HTTPS_PROXY");
    expect(aiApiProblem({ status: "fail", result: "unreachable", network: "tls_hostname" }).hint.settingsLink).toBe(true);
    expect(aiApiProblem({ status: "fail", result: "unreachable", network: "lạ" }).hint.text).toContain("Lỗi mạng không rõ loại.");
  });
  it("không chuỗi nào trông như URL, host, key hay model", () => {
    const all: AiApiCheckDto[] = [
      { status: "not_configured", reason: "base_url_not_set" },
      { status: "fail", result: "key_rejected", httpStatus: 401 },
      { status: "fail", result: "unreachable", network: "network" },
    ];
    for (const a of all) if (a.status !== "ok") expect(JSON.stringify(aiApiProblem(a))).not.toMatch(SECRET_LIKE);
  });
});

describe("Claude CLI khi đang dịch qua API", () => {
  it("ghi chú không dùng chỉ khi provider API", () => {
    expect(claudeUnused(env())).toBe(true);
    expect(claudeUnused(env({ aiProvider: "claude-cli" }))).toBe(false);
  });
  it("not_runnable: vàng khi dùng API, đỏ khi dùng Claude CLI; config_problem luôn đỏ", () => {
    const nr = { status: "not_runnable", reason: "not_found" } as const;
    expect(claudeBadge(env({ claudeCli: nr }))).toEqual({ tone: "warning", label: "Không chạy được" });
    expect(claudeProblemTone(env({ claudeCli: nr }))).toBe("warning");
    expect(claudeBadge(env({ claudeCli: nr, aiProvider: "claude-cli" }))).toEqual({ tone: "failed", label: "Lỗi" });
    expect(claudeProblemTone(env({ claudeCli: nr, aiProvider: "claude-cli" }))).toBe("failed");
    const cp = { status: "config_problem", code: "config_missing" } as const;
    expect(claudeBadge(env({ claudeCli: cp }))).toEqual({ tone: "failed", label: "Lỗi" });
    expect(claudeProblemTone(env({ claudeCli: cp }))).toBe("failed");
  });
});

describe("Lần gọi model cuối theo provider", () => {
  it("nhãn provider", () => {
    expect(aiProviderName("claude-cli")).toBe("Claude CLI");
    expect(engineProviderLabel("anthropic-api")).toBe("qua API (LiteLLM)");
    expect(engineProviderLabel("claude-cli")).toBe("qua Claude CLI");
  });
  it("nhãn theo mã: API đổi process_failed và not_configured, giữ mã khác như 009", () => {
    expect(engineLeadFor("anthropic-api", "process_failed")).toBe("LiteLLM trả lỗi · mã `process_failed`");
    expect(engineLeadFor("anthropic-api", "not_configured")).toBe("API (LiteLLM) chưa dùng được · mã `not_configured`");
    expect(engineLeadFor("anthropic-api", "timeout")).toBe("Quá thời gian · mã `timeout`");
    expect(engineLeadFor("claude-cli", "process_failed")).toBe("Claude CLI lỗi · mã `process_failed`");
    expect(engineLeadFor(null, "process_failed")).toBe("Claude CLI lỗi · mã `process_failed`");
  });
  it("gợi ý theo mã cho API; bản ghi cũ dùng bản Claude CLI", () => {
    expect(engineNoteFor("anthropic-api", "process_failed")).toContain("bấm “Kiểm lại” để xem khối API (LiteLLM)");
    expect(engineNoteFor("anthropic-api", "not_configured")).toContain("trang Cài đặt AI");
    expect(engineNoteFor("anthropic-api", "timeout")).toContain("`translator.timeoutSeconds` trong `config.json`"); // 121
    expect(engineNoteFor("anthropic-api", "input_too_large")).toBe("Lỗi của một issue, API (LiteLLM) vẫn chạy bình thường.");
    expect(engineNoteFor("anthropic-api", "bad_output")).toBe("Job tự thử lại theo lịch. Thường tự hết khi dịch lại.");
    expect(engineNoteFor(null, "input_too_large")).toContain("Claude CLI vẫn chạy bình thường");
  });
});
