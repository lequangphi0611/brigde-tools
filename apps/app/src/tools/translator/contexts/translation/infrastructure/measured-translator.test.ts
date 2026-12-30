import { TranslationFailure, type TranslationRequest, type TranslationResult, type Translator } from "@app/core-translate";
import { expect, it } from "vitest";
import type { ExternalCalls } from "../../../../../shared/ports/external-calls.port.ts";
import { measuredTranslator } from "./measured-translator.ts";

const RESULT: TranslationResult = { segments: [], model: "m" };

async function outcomeOf(result: TranslationResult | Error, ownKey = false) {
  const seen: unknown[] = [];
  const calls: ExternalCalls = { start: (service, tool) => (outcome) => void seen.push(`${service} ${tool} ${outcome}`) };
  const inner: Translator = { translate: async () => (result instanceof Error ? Promise.reject(result) : result) };
  expect(await measuredTranslator(inner, calls, ownKey).translate({} as TranslationRequest).catch((e: unknown) => e)).toBe(result);
  return seen;
}

it("222 AC-3 lượt dịch: lý do thật nằm ở `detail` khi bị gộp thành process_failed; huỷ và chưa cấu hình thì không tính", async () => {
  expect(await outcomeOf(RESULT)).toEqual(["ai translator ok"]);
  expect(await outcomeOf(new TranslationFailure("timeout"))).toEqual(["ai translator failed"]);
  expect(await outcomeOf(new TranslationFailure("bad_output", undefined, "missing_segment"))).toEqual(["ai translator failed"]);
  expect(await outcomeOf(new TranslationFailure("process_failed", undefined, "rate_limited"))).toEqual(["ai translator limited"]);
  expect(await outcomeOf(new TranslationFailure("process_failed", undefined, "key_rejected"))).toEqual(["ai translator failed"]);
  expect(await outcomeOf(new TranslationFailure("process_failed", undefined, "key_rejected"), true)).toEqual(["ai translator ok"]);
  expect(await outcomeOf(new TranslationFailure("not_configured", undefined, "config_invalid"))).toEqual(["ai translator uncounted"]);
  expect(await outcomeOf(Object.assign(new Error("aborted"), { name: "AbortError" }))).toEqual(["ai translator uncounted"]);
});
