import { expect, it } from "vitest";
import { aiOutcomeOf } from "./ai-outcome.ts";

it.each([
  ["timeout", "failed", "failed"], ["unreachable", "failed", "failed"], ["bad_output", "failed", "failed"], ["process_failed", "failed", "failed"], ["lạ", "failed", "failed"],
  ["rate_limited", "limited", "limited"], ["output_too_large", "ok", "ok"], ["key_rejected", "ok", "failed"], ["access_denied", "ok", "failed"],
  ["aborted", "uncounted", "uncounted"], ["not_configured", "uncounted", "uncounted"], ["credential_unsupported", "uncounted", "uncounted"], ["input_too_large", "uncounted", "uncounted"],
])("222 AC-3 AI hỏng vì %s: key riêng → %s, key chung → %s", (reason, own, shared) => {
  expect([aiOutcomeOf(reason, true), aiOutcomeOf(reason, false)]).toEqual([own, shared]);
});
