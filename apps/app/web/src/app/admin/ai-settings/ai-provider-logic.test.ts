import { describe, expect, it } from "vitest";
import { deleteKeyBlocked, keepProviderError, providerBlockView, providerErrorView, sharedScopeCliNote } from "./ai-provider-logic.ts";
import { keyErrorMessage } from "./ai-settings-logic.ts";
import type { AiProviderView } from "./api.ts";

const CLI_OK: AiProviderView = { provider: "claude-cli", api: { available: true } };
const cliBlocked = (reason: "base_url_not_set" | "base_url_needs_reentry" | "key_not_set" | "key_needs_reentry"): AiProviderView => ({ provider: "claude-cli", api: { available: false, reason } });
const API_OK: AiProviderView = { provider: "anthropic-api", api: { available: true } };
const API_LOST: AiProviderView = { provider: "anthropic-api", api: { available: false, reason: "key_needs_reentry" } };

describe("071 khối provider: state theo dữ liệu đã lưu", () => {
  it("state 1: CLI, API chọn được → badge CLI neutral, gợi ý parity, không lý do, không cảnh báo", () => {
    const v = providerBlockView(CLI_OK, null);
    expect(v.checked).toBe("claude-cli");
    expect(v.badge).toEqual({ value: "claude-cli", text: "Đang dùng Claude CLI", tone: "neutral" });
    expect(v.unavailable).toBeNull();
    expect(v.warning).toBeNull();
    expect(v.showParityHint).toBe(true);
    expect(v.busy).toBe(false);
    expect(v.disabled).toEqual({ "claude-cli": false, "anthropic-api": false });
  });

  it("state 2: CLI, API vô hiệu → lý do theo reason, nguyên văn mục UI", () => {
    const table = {
      base_url_not_set: "Chưa chọn được: cần đặt base URL ở khối “Base URL của LiteLLM” bên dưới.",
      base_url_needs_reentry: "Chưa chọn được: base URL cần nhập lại ở khối “Base URL của LiteLLM” bên dưới.",
      key_not_set: "Chưa chọn được: cần lưu key ở khối “Key của app” bên dưới.",
      key_needs_reentry: "Chưa chọn được: key cần nhập lại ở khối “Key của app” bên dưới.",
    } as const;
    for (const [reason, text] of Object.entries(table) as Array<[keyof typeof table, string]>) {
      const v = providerBlockView(cliBlocked(reason), null);
      expect(v.unavailable).toEqual({ reason, text });
      expect(v.disabled).toEqual({ "claude-cli": false, "anthropic-api": true });
      expect(v.warning).toBeNull();
      expect(v.showParityHint).toBe(true);
    }
  });

  it("state 3: đang dùng API → badge API neutral, không gợi ý parity, hai lựa chọn bật", () => {
    const v = providerBlockView(API_OK, null);
    expect(v.checked).toBe("anthropic-api");
    expect(v.badge).toEqual({ value: "anthropic-api", text: "Đang dùng API (LiteLLM)", tone: "neutral" });
    expect(v.showParityHint).toBe(false);
    expect(v.warning).toBeNull();
    expect(v.disabled).toEqual({ "claude-cli": false, "anthropic-api": false });
  });

  it("state 4: API mà credential không dùng được → cảnh báo theo reason, badge warning, không hiện lý do vô hiệu, CLI bấm được", () => {
    const v = providerBlockView(API_LOST, null);
    expect(v.badge.tone).toBe("warning");
    expect(v.warning).toEqual({
      reason: "key_needs_reentry",
      title: "Job dịch đang chờ: API (LiteLLM) chưa dùng được",
      first: "Key đã lưu không giải mã được, cần nhập lại.",
      common:
        "App không tự chuyển sang Claude CLI: job dịch chờ rồi tự thử lại sau, không tính vào số lần thử. Sửa ở khối bên dưới, hoặc chọn Claude CLI để lần chạy kế tiếp của job dùng Claude CLI.",
    });
    expect(v.unavailable).toBeNull();
    expect(v.disabled["claude-cli"]).toBe(false);
    const firsts = {
      base_url_not_set: "Base URL của LiteLLM chưa được đặt.",
      base_url_needs_reentry: "Base URL đã lưu không giải mã được, cần nhập lại.",
      key_not_set: "Key của app chưa được lưu.",
    } as const;
    for (const [reason, first] of Object.entries(firsts) as Array<[keyof typeof firsts, string]>) {
      expect(providerBlockView({ provider: "anthropic-api", api: { available: false, reason } }, null).warning?.first).toBe(first);
    }
  });

  it("state 5: đang gửi → lựa chọn mới chọn tạm, badge giữ giá trị server, hai radio vô hiệu, không gợi ý parity", () => {
    const v = providerBlockView(CLI_OK, "anthropic-api");
    expect(v.checked).toBe("anthropic-api");
    expect(v.badge.value).toBe("claude-cli");
    expect(v.busy).toBe(true);
    expect(v.disabled).toEqual({ "claude-cli": true, "anthropic-api": true });
    expect(v.showParityHint).toBe(false);
  });
});

describe("071 câu lỗi khi đổi provider (state 6)", () => {
  it("provider_unavailable theo reason", () => {
    expect(providerErrorView("provider_unavailable", "base_url_not_set")).toEqual({
      error: "provider_unavailable",
      reason: "base_url_not_set",
      text: "Không chọn được API (LiteLLM): base URL chưa được đặt.",
    });
    expect(providerErrorView("provider_unavailable", "base_url_needs_reentry").text).toBe("Không chọn được API (LiteLLM): base URL cần nhập lại.");
    expect(providerErrorView("provider_unavailable", "key_not_set").text).toBe("Không chọn được API (LiteLLM): key của app chưa được lưu.");
    expect(providerErrorView("provider_unavailable", "key_needs_reentry").text).toBe("Không chọn được API (LiteLLM): key cần nhập lại.");
  });

  it("mạng, mã khác, provider_unavailable thiếu/lạ reason → câu chung, không data-reason", () => {
    const generic = "Không đổi được cách gọi model, hãy thử lại.";
    expect(providerErrorView("network", undefined)).toEqual({ error: "network", text: generic });
    expect(providerErrorView("invalid_input", undefined)).toEqual({ error: "invalid_input", text: generic });
    expect(providerErrorView("provider_unavailable", "bogus")).toEqual({ error: "provider_unavailable", text: generic });
    expect(providerErrorView("provider_unavailable", undefined)).toEqual({ error: "provider_unavailable", text: generic });
  });
});

describe("071 câu lỗi provider: khi nào xoá theo dữ liệu server (review)", () => {
  it("AC-5: trang đọc lại thấy API vô hiệu kèm lý do → giữ câu lỗi", () => {
    expect(keepProviderError(CLI_OK, cliBlocked("base_url_needs_reentry"))).toBe(true);
  });

  it("dữ liệu đọc lại không đổi, hoặc API vẫn vô hiệu (đổi lý do) → giữ câu lỗi", () => {
    expect(keepProviderError(CLI_OK, CLI_OK)).toBe(true);
    expect(keepProviderError(cliBlocked("base_url_needs_reentry"), cliBlocked("base_url_needs_reentry"))).toBe(true);
    expect(keepProviderError(cliBlocked("base_url_needs_reentry"), cliBlocked("key_not_set"))).toBe(true);
  });

  it("API từ vô hiệu đổi sang chọn được (admin nhập lại base URL/key) → xoá câu lỗi", () => {
    expect(keepProviderError(cliBlocked("base_url_needs_reentry"), CLI_OK)).toBe(false);
    expect(keepProviderError(cliBlocked("key_needs_reentry"), CLI_OK)).toBe(false);
  });

  it("provider đã lưu đổi (vd. tab khác chọn) → xoá câu lỗi", () => {
    expect(keepProviderError(CLI_OK, API_OK)).toBe(false);
    expect(keepProviderError(API_OK, CLI_OK)).toBe(false);
    expect(keepProviderError(API_LOST, cliBlocked("key_needs_reentry"))).toBe(false);
  });
});

describe("071 AC-10 khối Key khi đang dùng API (state 3, 7)", () => {
  it("nút Xoá key bị chặn khi provider đã lưu là anthropic-api (kể cả credential mất), không chặn khi CLI hoặc chưa tải", () => {
    expect(deleteKeyBlocked(API_OK)).toBe(true);
    expect(deleteKeyBlocked(API_LOST)).toBe(true);
    expect(deleteKeyBlocked(CLI_OK)).toBe(false);
    expect(deleteKeyBlocked(undefined)).toBe(false);
  });

  it("keyErrorMessage: provider_in_use (hộp xoá gặp 409)", () => {
    expect(keyErrorMessage("provider_in_use", "set")).toBe(
      "Không xoá được: app đang dùng API (LiteLLM) để dịch. Chọn Claude CLI ở khối “Cách gọi model khi dịch” trước, rồi xoá.",
    );
  });
});

describe("071 D-3 query provider là con của [\"admin\", \"ai-settings\"]", () => {
  it("chủ đề admin.aiSettings và lần ghi của trang (invalidate theo tiền tố) làm query provider cũ đi", async () => {
    const { QueryClient } = await import("@tanstack/react-query");
    const { aiProviderQueryKey, aiSettingsQueryKey } = await import("./api.ts");
    const { queryKeysForTopics } = await import("../../../shared/api/change-feed/topics.ts");
    const client = new QueryClient();
    client.setQueryData(aiProviderQueryKey, CLI_OK);
    expect(queryKeysForTopics(["admin.aiSettings"])).toEqual([aiSettingsQueryKey]);
    await client.invalidateQueries({ queryKey: aiSettingsQueryKey });
    expect(client.getQueryState(aiProviderQueryKey)?.isInvalidated).toBe(true);
  });
});

describe("191 A7 câu ở khối Phạm vi key chung theo cách dịch", () => {
  it("Claude CLI thì nói job tự dịch không dùng key của app; API thì không có câu", () => {
    expect(sharedScopeCliNote("claude-cli")).toBe("Đang dịch bằng Claude CLI: job tự dịch và Dịch ngay của mọi người không dùng key của app.");
    expect(sharedScopeCliNote("anthropic-api")).toBeNull();
  });
});
