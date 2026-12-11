import type { AiApiCheck, AiProviderCheck, EnvironmentReport } from "../domain/environment-report.ts";

/** Phần `api=…` của `[check]` (072, D-4): chỉ mã và số HTTP. */
function apiPart(api: AiApiCheck): string {
  switch (api.status) {
    case "ok":
      return api.modelListed ? "OK" : "OK:model_unlisted";
    case "not_configured":
      return `FAIL:not_configured:${api.reason}`;
    case "fail":
      if (api.result === "unreachable") return `FAIL:unreachable:${api.network}`;
      if (api.result === "bad_response") return "FAIL:bad_response";
      return `FAIL:${api.result}:${api.httpStatus}`;
  }
}

function aiPart(ai: AiProviderCheck): string {
  return ai.provider === "anthropic-api" ? `provider=anthropic-api api=${apiPart(ai.api)}` : `provider=${ai.provider}`;
}

/**
 * Dòng log `[check] gh=… claude=… provider=… [api=…]`. Chỉ mã: không login, `GH_HOST`, đường dẫn, phiên bản, token, URL, host,
 * model, dấu vân (gõ lại được để gửi đi). Phần `gh=… claude=…` giữ như 009; 072 nối provider và kết quả API ở cuối.
 */
export function formatCheckLine(report: EnvironmentReport): string {
  const gh = report.github.status === "ok" ? "OK" : `FAIL:${report.github.reason}`;
  const c = report.claudeCli;
  const claude =
    c.status === "ok" ? "OK" : c.status === "config_problem" ? `FAIL:${c.code}${c.field ? `:${c.field}` : ""}` : `FAIL:${c.reason}`;
  return `[check] gh=${gh} claude=${claude} ${aiPart(report.ai)}`;
}
