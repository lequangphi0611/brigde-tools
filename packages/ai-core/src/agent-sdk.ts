/**
 * Entry phụ `@app/ai-core/agent-sdk` (064): phép thử gọi Agent SDK. Entry `@app/ai-core` KHÔNG import file này,
 * nên tool dùng AI core mà không cài SDK không bao giờ nạp SDK.
 */
export {
  AgentSdkProbeFailure, loadAgentSdkQuery, probeAgentSdkCall, probeAgentSdkModels,
  type AgentSdkMessage, type AgentSdkModelInfo, type AgentSdkProbeDeps, type AgentSdkProbeResult, type AgentSdkQuery, type AgentSdkQueryFn,
} from "./infrastructure/agent-sdk/agent-sdk-probe.ts";
export {
  SDK_PROBE_PROMPT, collectPassthroughEnv, isPublicClaudeId, isPublicClaudeIdOrAlias, parentClaudeEnvNames, redactSecrets, safeId,
  type CredentialVar, type ProbeCallInput, type SettingSourcesMode,
} from "./infrastructure/agent-sdk/probe-options.ts";
