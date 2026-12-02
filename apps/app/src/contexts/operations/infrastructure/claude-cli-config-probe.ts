import { loadCliConfig, probeClaudeCliVersion } from "@app/core-translate";
import type { ClaudeCliProbe } from "../application/claude-cli-probe.port.ts";
import type { ClaudeCliCheck } from "../domain/environment-report.ts";

/**
 * Adapter `ClaudeCliProbe` (009, ADR-0019): mức (i) đọc lại + kiểm file cấu hình mỗi lần (lỗi → `config_problem`, không spawn),
 * mức (ii) `<command> <args> --version` qua runner của core-translate. Không gọi `claude -p`, không trả stderr/`env`/đường dẫn.
 */
export class ClaudeCliConfigProbe implements ClaudeCliProbe {
  constructor(
    private readonly configPath: string,
    private readonly probe: typeof probeClaudeCliVersion = probeClaudeCliVersion,
  ) {}

  async check(): Promise<ClaudeCliCheck> {
    const loaded = await loadCliConfig(this.configPath);
    if (!loaded.ok) return { status: "config_problem", code: loaded.code, ...(loaded.field ? { field: loaded.field } : {}) };
    const result = await this.probe(loaded.config);
    return result.ok ? { status: "ok", version: result.version } : { status: "not_runnable", reason: result.reason };
  }
}
