import type { ClaudeCliProbe } from "../tools/translator/contexts/operations/application/claude-cli-probe.port.ts";
import type { ClaudeCliCheck } from "../tools/translator/contexts/operations/domain/environment-report.ts";

/** Mặc định của chế độ fake (009): Claude CLI chạy được. */
export const DEFAULT_FAKE_CLAUDE_CLI_CHECK: ClaudeCliCheck = { status: "ok", version: "0.0.0-fake" };

/** Fake `ClaudeCliProbe` cho e2e: trả kết quả đã đặt cho mọi lần kiểm tới khi đặt lại hoặc `reset()`. */
export class ScriptedClaudeCliProbe implements ClaudeCliProbe {
  private result: ClaudeCliCheck = DEFAULT_FAKE_CLAUDE_CLI_CHECK;
  /** Số lần `check()` đã gọi (test kiểm GET không kích hoạt kiểm). */
  calls = 0;

  set(result: ClaudeCliCheck): void {
    this.result = result;
  }

  reset(): void {
    this.result = DEFAULT_FAKE_CLAUDE_CLI_CHECK;
  }

  async check(): Promise<ClaudeCliCheck> {
    this.calls++;
    return this.result;
  }
}
