import { AiCallFailure, FakeAiProvider, type AiCallRequest, type AiCredential, type FakeAiStep } from "@app/ai-core";
import { FAKE_CLAUDE_CLI_PATH } from "@app/ai-core/testing";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runTranslatorContract } from "../application/translator.contract.ts";
import { TranslationFailure } from "../application/translation-failure.ts";
import type { TranslationRequest } from "../application/translator.port.ts";
import { AiTranslator } from "./ai-translator.ts";
import { ClaudeCliTranslator } from "./claude-cli/claude-cli-translator.ts";
import { TRANSLATION_OUTPUT_JSON_SCHEMA, translationSystemPrompt } from "./claude-cli/translation-prompt.ts";

const ja2vi = { from: "ja", to: "vi" } as const;
const CRED: AiCredential = { token: "sk-test-TOKEN-070", baseUrl: "https://litellm.corp-test.local/gw", model: "corp/Fast-Alias@2", authHeader: "bearer" };

/** Các đoạn `<segment id="sK">…</segment>` của stdin dịch, theo thứ tự. */
function segmentsOf(content: string): Array<{ id: string; text: string }> {
  return [...content.matchAll(/<segment id="([^"]+)">([\s\S]*?)<\/segment>/g)].map((m) => ({ id: m[1]!, text: m[2]! }));
}

/** Output đúng: "[vi] " + nội dung từng đoạn (như fake CLI ở chế độ ok). */
const echo = (request: AiCallRequest): FakeAiStep => ({
  output: { segments: segmentsOf(request.content).map((s) => ({ id: s.id, translation: `[vi] ${s.text}` })) },
});

const fake = (script: (request: AiCallRequest, i: number) => FakeAiStep = echo, acceptsCredential = false) =>
  new FakeAiProvider({ script, acceptsCredential });

const req = (segments: Array<[string, string]>, hint?: string): TranslationRequest => ({
  direction: ja2vi,
  segments: segments.map(([id, text]) => ({ id, text })),
  context: { glossary: [], ...(hint ? { hint } : {}) },
});
const jp = (n: number, ch = "あ") => ch.repeat(n);
const failure = async (p: Promise<unknown>): Promise<TranslationFailure> => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(TranslationFailure);
  return e as TranslationFailure;
};

runTranslatorContract("AiTranslator(FakeAiProvider)", {
  create: () => new AiTranslator({ provider: fake(), maxInputChars: 30_000 }),
  model: "fake-model",
});
runTranslatorContract("AiTranslator(FakeAiProvider, credential)", {
  create: () => new AiTranslator({ provider: fake(echo, true), maxInputChars: 30_000, credential: CRED }),
  model: "fake-model",
});

describe("AiTranslator (070 AC-1)", () => {
  it("mọi lần provider.call nhận đúng credential đã truyền lúc dựng", async () => {
    const provider = fake(echo, true);
    await new AiTranslator({ provider, maxInputChars: 1000, credential: CRED }).translate(req([["a", jp(400)], ["b", jp(400, "い")], ["c", jp(400, "う")]]));
    expect(provider.requests.length).toBeGreaterThan(1);
    for (const r of provider.requests) expect(r.credential).toBe(CRED);
  });

  it("không truyền credential khi không có lúc dựng; timeoutMs chỉ truyền khi có", async () => {
    const provider = fake();
    await new AiTranslator({ provider, maxInputChars: 1000 }).translate(req([["a", "一"]]));
    expect("credential" in provider.requests[0]!).toBe(false);
    expect("timeoutMs" in provider.requests[0]!).toBe(false);
    const timed = fake();
    await new AiTranslator({ provider: timed, maxInputChars: 1000, timeoutMs: 12_000 }).translate(req([["a", "一"]]));
    expect(timed.requests[0]!.timeoutMs).toBe(12_000);
  });

  it("chia lô giống ClaudeCliTranslator với cùng maxInputChars: cùng số lô, cùng stdin, cùng system prompt, cùng schema", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ghit-ai-translator-test-"));
    const record = join(dir, "rec.jsonl");
    const configPath = join(dir, "config.json");
    writeFileSync(
      configPath,
      JSON.stringify({ command: process.execPath, args: [FAKE_CLAUDE_CLI_PATH, "--fake-mode", "ok", "--fake-record", record], timeoutSeconds: 30, maxInputChars: 1000 }),
    );
    const request: TranslationRequest = {
      direction: ja2vi,
      segments: [["title", jp(400)], ["body", "課題" + jp(400, "い")], ["comment-1", jp(400, "う")], ["comment-2", jp(400, "え")]].map(([id, text]) => ({ id: id!, text: text! })),
      context: { glossary: [{ ja: "課題", vi: "issue" }], hint: "決済基盤" },
    };
    const cli = await new ClaudeCliTranslator(configPath).translate(request);
    const provider = fake();
    const ai = await new AiTranslator({ provider, maxInputChars: 1000 }).translate(request);

    const cliStdin = readFileSync(record, "utf8").trim().split("\n").map((l) => JSON.parse(l).stdin as string);
    expect(cliStdin.length).toBeGreaterThan(1);
    expect(provider.requests.map((r) => r.content)).toEqual(cliStdin);
    expect(provider.requests[0]!.systemPrompt).toBe(translationSystemPrompt(ja2vi, { hasGlossary: true }));
    for (const r of provider.requests) expect(r.outputSchema).toBe(TRANSLATION_OUTPUT_JSON_SCHEMA);
    expect(ai.segments).toEqual(cli.segments);
  });

  it("model là model của lô đầu; lô gọi tuần tự, giữ thứ tự", async () => {
    const provider = fake((r, i) => ({ ...(echo(r) as { output: unknown }), model: `m${i}` }));
    const four: Array<[string, string]> = [["title", jp(400)], ["body", jp(400, "い")], ["comment-1", jp(400, "う")], ["comment-2", jp(400, "え")]];
    const r = await new AiTranslator({ provider, maxInputChars: 1000 }).translate(req(four));
    expect(provider.requests).toHaveLength(2);
    expect(r.model).toBe("m0");
    expect(r.segments.map((s) => s.text)).toEqual(four.map(([, t]) => `[vi] ${t}`));
  });

  it("một đoạn vượt maxInputChars → input_too_large, không gọi provider, message trung tính", async () => {
    const provider = fake();
    const e = await failure(new AiTranslator({ provider, maxInputChars: 1000 }).translate(req([["a", jp(1200)]])));
    expect(e.reason).toBe("input_too_large");
    expect(e.message).toBe("Nội dung vượt giới hạn độ dài gửi tới model");
    expect(provider.requests).toHaveLength(0);
  });

  it("request sai là lỗi lập trình, không gọi provider", async () => {
    const provider = fake();
    await expect(new AiTranslator({ provider, maxInputChars: 1000 }).translate(req([["a", "x"], ["a", "y"]]))).rejects.toThrow(Error);
    expect(provider.requests).toHaveLength(0);
  });

  it("maxInputChars không hợp lệ → lỗi lập trình lúc dựng", () => {
    for (const m of [0, -1, 1.5, Number.NaN]) expect(() => new AiTranslator({ provider: fake(), maxInputChars: m })).toThrow(Error);
  });

  it("signal đã abort → AbortError, không gọi provider; abort giữa chừng → AbortError, không gọi lô sau", async () => {
    const provider = fake();
    const ac = new AbortController();
    ac.abort();
    await expect(new AiTranslator({ provider, maxInputChars: 1000 }).translate(req([["a", "一"]]), { signal: ac.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(provider.requests).toHaveLength(0);

    const hanging = new FakeAiProvider({ script: () => "hang" });
    const ac2 = new AbortController();
    const p = new AiTranslator({ provider: hanging, maxInputChars: 1000 }).translate(req([["a", jp(700)], ["b", jp(700)]]), { signal: ac2.signal });
    const assertion = expect(p).rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => expect(hanging.requests).toHaveLength(1));
    ac2.abort();
    await assertion;
    expect(hanging.requests).toHaveLength(1);
  });
});

describe("AiTranslator kiểm tra chặt như adapter CLI (070 AC-2)", () => {
  const three: Array<[string, string]> = [["title", "一"], ["body", "二"], ["comment-1", "三"]];
  const withSegments = (f: (segs: Array<{ id: string; translation: string }>) => unknown) => (r: AiCallRequest): FakeAiStep => ({
    output: f(segmentsOf(r.content).map((s) => ({ id: s.id, translation: `[vi] ${s.text}` }))),
  });

  it.each([
    ["missing_segment", withSegments((s) => ({ segments: s.slice(0, -1) }))],
    ["unexpected_segment", withSegments((s) => ({ segments: [...s, { id: "s99", translation: "x" }] }))],
    ["duplicate_segment", withSegments((s) => ({ segments: [...s, s[0]] }))],
    ["invalid_schema", withSegments(() => ({ items: [] }))],
  ] as const)("%s → bad_output", async (detail, script) => {
    const e = await failure(new AiTranslator({ provider: fake(script), maxInputChars: 30_000 }).translate(req(three)));
    expect([e.reason, e.detail]).toEqual(["bad_output", detail]);
    expect(e.message).toBe("Model trả kết quả không hợp lệ");
  });

  it("mất chỗ giữ ⟦N⟧ → bad_output placeholder_mismatch", async () => {
    const drop = withSegments((s) => ({ segments: s.map((x) => ({ id: x.id, translation: x.translation.replace(/⟦\d+⟧/g, "") })) }));
    const e = await failure(new AiTranslator({ provider: fake(drop), maxInputChars: 30_000 }).translate(req([["a", "`npm test` を実行"]])));
    expect([e.reason, e.detail]).toEqual(["bad_output", "placeholder_mismatch"]);
  });

  it("lô sau sai thì không trả kết quả một phần, dừng ở lô đó", async () => {
    const provider = fake((r, i) => (i === 0 ? echo(r) : { output: { segments: [] } }));
    const five: Array<[string, string]> = [["a", jp(400)], ["b", jp(400)], ["c", jp(400)], ["d", jp(400)], ["e", jp(400)]];
    const e = await failure(new AiTranslator({ provider, maxInputChars: 1000 }).translate(req(five)));
    expect([e.reason, e.detail]).toEqual(["bad_output", "missing_segment"]);
    expect(provider.requests).toHaveLength(2);
  });
});

describe("AiTranslator ánh xạ lỗi AI (070 AC-3)", () => {
  const secret = req([["body", "機密の内容です"]]);
  const failWith = (reason: AiCallFailure["reason"]) => async () => {
    const translator = new AiTranslator({ provider: fake(() => new AiCallFailure(reason, undefined, "status=429")), maxInputChars: 30_000 });
    return translator.translate(secret).then(() => null, (x: unknown) => x as Error);
  };

  it.each([
    ["timeout", "timeout"],
    ["bad_output", "bad_output"],
    ["process_failed", "process_failed"],
  ] as const)("%s → TranslationFailure %s, không detail, stderrTail = diagnostic", async (reason, expected) => {
    const e = (await failWith(reason)()) as TranslationFailure;
    expect(e).toBeInstanceOf(TranslationFailure);
    expect([e.reason, e.detail, e.stderrTail]).toEqual([expected, undefined, "status=429"]);
    expect(e.message).not.toContain("機密");
  });

  it("aborted → AbortError", async () => {
    const e = await failWith("aborted")();
    expect(e).not.toBeInstanceOf(TranslationFailure);
    expect(e?.name).toBe("AbortError");
  });

  it.each(["key_rejected", "access_denied", "rate_limited", "unreachable", "credential_unsupported"] as const)(
    "%s → process_failed, detail = lý do AI, stderrTail = diagnostic",
    async (reason) => {
      const e = (await failWith(reason)()) as TranslationFailure;
      expect(e).toBeInstanceOf(TranslationFailure);
      expect([e.reason, e.detail, e.stderrTail]).toEqual(["process_failed", reason, "status=429"]);
      expect(e.message).toBe("Lần gọi model thất bại");
      expect(e.message).not.toContain("機密");
    },
  );

  it("message riêng của provider được giữ (provider bảo đảm không chứa nội dung)", async () => {
    const translator = new AiTranslator({ provider: fake(() => new AiCallFailure("unreachable", "Không kết nối được gateway")), maxInputChars: 30_000 });
    const e = await failure(translator.translate(secret));
    expect([e.message, e.detail, e.stderrTail]).toEqual(["Không kết nối được gateway", "unreachable", undefined]);
  });

  it("credential truyền cho provider không nhận credential → process_failed credential_unsupported", async () => {
    const e = await failure(new AiTranslator({ provider: fake(), maxInputChars: 30_000, credential: CRED }).translate(secret));
    expect([e.reason, e.detail]).toEqual(["process_failed", "credential_unsupported"]);
  });
});

describe("AiTranslator chạm trần output (121 AC-6, AC-8)", () => {
  const three = () => req([["a", jp(400)], ["b", jp(400, "い")], ["c", jp(400, "う")]]);

  it("lô 2 chạm trần → output_too_large, lô 3 không được gọi, bad_output không cờ vẫn bad_output", async () => {
    const provider = fake((request, i) => (i === 1 ? new AiCallFailure("bad_output", undefined, "stop=max_tokens json=ok mode=prompt", true) : echo(request)));
    const e = await failure(new AiTranslator({ provider, maxInputChars: 800 }).translate(three()));
    expect(e.reason).toBe("output_too_large");
    expect(e.message).toBe("Bản dịch vượt giới hạn output token của model");
    expect(provider.requests).toHaveLength(2);
    const plain = fake(() => new AiCallFailure("bad_output", undefined, "stop=none json=not_json mode=prompt"));
    expect((await failure(new AiTranslator({ provider: plain, maxInputChars: 800 }).translate(three()))).reason).toBe("bad_output");
  });

  it("outputTokens = lớn nhất các lần gọi con; không lần nào báo → vắng", async () => {
    const usages = [{ outputTokens: 1200 }, { outputTokens: 27311 }, undefined];
    const provider = fake((request, i) => ({ ...(echo(request) as { output: unknown }), ...(usages[i] ? { usage: usages[i] } : {}) }));
    const r = await new AiTranslator({ provider, maxInputChars: 800 }).translate(three());
    expect(provider.requests).toHaveLength(3);
    expect(r.outputTokens).toBe(27311);
    const none = await new AiTranslator({ provider: fake(), maxInputChars: 800 }).translate(three());
    expect("outputTokens" in none).toBe(false);
  });
});
