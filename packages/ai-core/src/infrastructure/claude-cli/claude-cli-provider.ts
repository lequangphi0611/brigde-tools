import { AiCallFailure, CREDENTIAL_UNSUPPORTED_MESSAGE } from "../../application/ai-call-failure.ts";
import type { AiCallOptions, AiCallRequest, AiCallResult, AiProvider } from "../../application/ai-provider.port.ts";
import { CliRunFailure, runClaudeCli, type CliRunResult, type RunClaudeCliInput } from "./claude-cli-runner.ts";
import type { CliConfig } from "./cli-config.ts";

type Runner = (input: RunClaudeCliInput) => Promise<CliRunResult>;

/**
 * Provider `claude-cli` (ADR-0003, ADR-0039): bọc `runClaudeCli` đã giữ mọi bảo đảm an toàn (không shell, nội dung qua stdin,
 * cwd tạm rỗng, cờ cố định). Dựng từ một `CliConfig` đã đọc. Không hỗ trợ credential theo lần gọi (fail closed).
 */
export class ClaudeCliProvider implements AiProvider {
  readonly id = "claude-cli";

  /** `runner` chỉ để test kiểm giá trị truyền xuống; mặc định là `runClaudeCli`. */
  constructor(
    private readonly config: Pick<CliConfig, "command" | "args" | "timeoutSeconds"> & Partial<Pick<CliConfig, "env">>,
    private readonly runner: Runner = runClaudeCli,
  ) {}

  async call(request: AiCallRequest, options: AiCallOptions = {}): Promise<AiCallResult> {
    if (request.credential) throw new AiCallFailure("credential_unsupported", CREDENTIAL_UNSUPPORTED_MESSAGE);
    const config = request.timeoutMs === undefined ? this.config : { ...this.config, timeoutSeconds: request.timeoutMs / 1000 };
    try {
      const r = await this.runner({
        config,
        schema: request.outputSchema,
        systemPrompt: request.systemPrompt,
        stdin: request.content,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      return r.outputTokens === undefined ? { output: r.body, model: r.model } : { output: r.body, model: r.model, usage: { outputTokens: r.outputTokens } };
    } catch (e) {
      if (e instanceof CliRunFailure) throw new AiCallFailure(e.reason, e.hasCustomMessage ? e.message : undefined, e.stderrTail);
      throw e;
    }
  }
}
