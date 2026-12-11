import { CliRunFailure as AiCoreCliRunFailure } from "@app/ai-core";
import { describe, expect, it } from "vitest";
import * as api from "./index.ts";
import * as testingApi from "./testing.ts";
import type {
  AiTranslatorOptions,
  CachedTranslation,
  CacheStage,
  CachingObserver,
  CachingTranslatorOptions,
  ClaudeCliProbeResult,
  CliConfig,
  CliConfigField,
  CliConfigProblemCode,
  CliConfigResult,
  CliFailureReason,
  Direction,
  EngineVersion,
  Glossary,
  GlossaryTermInput,
  Language,
  ProtectedText,
  RestoreResult,
  TranslateOptions,
  TranslationCache,
  TranslationCacheKey,
  TranslationContext,
  TranslationFailureReason,
  TranslationRequest,
  TranslationResult,
  TranslationSegment,
  Translator,
} from "./index.ts";

// Kiểm kiểu: nếu một kiểu bị mất khỏi API công khai thì typecheck đỏ.
export type PublicTypes = [
  AiTranslatorOptions, CachedTranslation, CacheStage, CachingObserver, CachingTranslatorOptions, ClaudeCliProbeResult, CliConfig, CliConfigField,
  CliConfigProblemCode, CliConfigResult, CliFailureReason, Direction, EngineVersion, Glossary, GlossaryTermInput, Language,
  ProtectedText, RestoreResult, TranslateOptions, TranslationCache, TranslationCacheKey, TranslationContext,
  TranslationFailureReason, TranslationRequest, TranslationResult, TranslationSegment, Translator,
];

describe("API công khai của core-translate (AC-5)", () => {
  it("export runtime đúng danh sách cũ + AiTranslator (070), không thiếu không thừa", () => {
    expect(Object.keys(api).sort()).toEqual(
      [
        "TranslationFailure", "protect", "restore", "hasTranslatableText", "mergeGlossary", "relevantTerms", "termKey",
        "normalizeTermText", "glossaryVersion", "GLOSSARY_VERSION_EMPTY", "FakeTranslator", "ClaudeCliTranslator", "checkCliConfig",
        "loadCliConfig", "CLI_CONFIG_FIELDS", "CliRunFailure", "runClaudeCli", "probeClaudeCliVersion", "readCliResult", "fixedArgs",
        "claudeCliEngineVersion", "extractConfiguredModel", "CLAUDE_CLI_PROMPT_VERSION", "translationCacheKey", "cacheKeyString",
        "InMemoryTranslationCache", "CachingTranslator", "AiTranslator",
      ].sort(),
    );
  });

  it("entry testing đúng danh sách cũ", () => {
    expect(Object.keys(testingApi).sort()).toEqual(["runTranslationCacheContract", "runTranslatorContract"]);
  });

  it("CliRunFailure là cùng một class với của ai-core", () => {
    expect(api.CliRunFailure).toBe(AiCoreCliRunFailure);
    const e = new AiCoreCliRunFailure("timeout");
    expect(e instanceof api.CliRunFailure).toBe(true);
    expect(new api.CliRunFailure("timeout") instanceof AiCoreCliRunFailure).toBe(true);
  });
});
