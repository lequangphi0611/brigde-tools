export type { AiProvider, AiCallRequest, AiCallOptions, AiCallResult, AiCredential, AiAuthHeader, AiUsage } from "./application/ai-provider.port.ts";
export { AiCallFailure, type AiCallFailureReason } from "./application/ai-call-failure.ts";
export { FakeAiProvider, type FakeAiStep, type FakeAiScript, type FakeAiProviderOptions } from "./infrastructure/fake-ai-provider.ts";
export {
  checkCliConfig,
  loadCliConfig,
  extractConfiguredModel,
  CLI_CONFIG_FIELDS,
  FORBIDDEN_CLI_FLAGS,
  type CliConfig,
  type CliConfigResult,
  type CliConfigProblemCode,
  type CliConfigField,
} from "./infrastructure/claude-cli/cli-config.ts";
export {
  CliRunFailure,
  runClaudeCli,
  probeClaudeCliVersion,
  readCliResult,
  fixedArgs,
  findEnvelope,
  type ClaudeCliProbeResult,
  type CliFailureReason,
  type RunClaudeCliInput,
} from "./infrastructure/claude-cli/claude-cli-runner.ts";
export { ClaudeCliProvider } from "./infrastructure/claude-cli/claude-cli-provider.ts";
