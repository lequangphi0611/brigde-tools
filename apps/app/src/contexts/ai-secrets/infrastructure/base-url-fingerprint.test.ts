import { describe, expect, it } from "vitest";
import { parseAiBaseUrl } from "../domain/ai-base-url.ts";
import { baseUrlFingerprint } from "./base-url-fingerprint.ts";

/** Bảng vectơ dùng CHUNG với `cli/litellm-check/litellm-check-input.test.ts` (AC-19): giữ hai bảng giống hệt nhau. */
const FINGERPRINT_VECTORS: ReadonlyArray<readonly [string, string]> = [
  ["https://litellm.corp-test.local", "5afb497f"],
  ["https://litellm.corp-test.local/", "5afb497f"],
  ["https://LiteLLM.Corp-Test.local", "5afb497f"],
  ["https://litellm.corp-test.local/litellm", "fc9b99f2"],
  ["https://litellm.corp-test.local:8443/litellm/", "7d460090"],
];

describe("067 AC-19 baseUrlFingerprint khớp env hash= của litellm-check", () => {
  it.each(FINGERPRINT_VECTORS)("%s → %s", (input, hash) => {
    const parsed = parseAiBaseUrl(input);
    expect(parsed.ok && baseUrlFingerprint(parsed.url)).toBe(hash);
  });
});
