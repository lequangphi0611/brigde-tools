export type { Language, Direction } from "./domain/language.ts";
export type {
  Translator,
  TranslateOptions,
  TranslationContext,
  TranslationSegment,
  TranslationRequest,
  TranslationResult,
} from "./application/translator.port.ts";
export { TranslationFailure, type TranslationFailureReason } from "./application/translation-failure.ts";
export { protect, restore, hasTranslatableText, type ProtectedText, type RestoreResult } from "./domain/protected-spans.ts";
export {
  mergeGlossary,
  relevantTerms,
  termKey,
  normalizeTermText,
  glossaryVersion,
  GLOSSARY_VERSION_EMPTY,
  type Glossary,
  type GlossaryTermInput,
} from "./domain/glossary.ts";
export { FakeTranslator } from "./infrastructure/fake-translator.ts";
export { ClaudeCliTranslator } from "./infrastructure/claude-cli/claude-cli-translator.ts";
export { AiTranslator, type AiTranslatorOptions } from "./infrastructure/ai-translator.ts";
export { claudeCliEngineVersion } from "./infrastructure/claude-cli/claude-cli-engine-version.ts";
export { CLAUDE_CLI_PROMPT_VERSION } from "./infrastructure/claude-cli/translation-prompt.ts";
export { translationCacheKey, cacheKeyString, type TranslationCacheKey, type EngineVersion } from "./domain/translation-cache-key.ts";
export type { TranslationCache, CachedTranslation } from "./application/translation-cache.port.ts";
export { InMemoryTranslationCache } from "./infrastructure/in-memory-translation-cache.ts";
export { CachingTranslator, type CachingTranslatorOptions, type CachingObserver, type CacheStage } from "./application/caching-translator.ts";

// Nhóm CLI nay nằm ở AI core (ADR-0039); giữ re-export để API công khai không đổi.
/** @deprecated Import từ "@app/ai-core". */
export { checkCliConfig, loadCliConfig, CLI_CONFIG_FIELDS, extractConfiguredModel, CliRunFailure, runClaudeCli, probeClaudeCliVersion, readCliResult, fixedArgs } from "@app/ai-core";
/** @deprecated Import từ "@app/ai-core". */
export type { CliConfig, CliConfigResult, CliConfigProblemCode, CliConfigField, ClaudeCliProbeResult, CliFailureReason } from "@app/ai-core";
