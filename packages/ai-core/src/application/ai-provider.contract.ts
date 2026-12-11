import { describe, expect, it } from "vitest";
import { AiCallFailure } from "./ai-call-failure.ts";
import type { AiCallRequest, AiCredential, AiProvider } from "./ai-provider.port.ts";

export type AiContractScenario = "ok" | "garbage" | "fail" | "hang";

/** Provider dưới test cùng cách đếm số lần engine thật sự được gọi (fake: số request; CLI: số dòng record). */
export interface AiContractSubject {
  provider: AiProvider;
  engineCalls(): number | Promise<number>;
  /** Chỉ provider có process thật: sau abort process giả đã chết. */
  engineGone?(): boolean | Promise<boolean>;
  /** (069) Credential trộn vào mọi request của bộ hợp đồng (provider bắt buộc credential, vd. anthropic-api). Vắng → request không có credential. */
  credential?: AiCredential;
  /** (069) Chuỗi `diagnostic` phải chứa ở kịch bản `fail`. Mặc định `"not logged in"` (stderr của CLI giả). */
  failDiagnostic?: string;
}

const CONTENT = "バグを修正してください `npm test` [手順](https://example.test/a)";
const SYSTEM_PROMPT = "SYSTEM-PROMPT-MARKER";
const SCHEMA = { type: "object", properties: { translation: { type: "string" } }, required: ["translation"] };

/**
 * Bộ hợp đồng chung cho mọi `AiProvider` (như `runTranslatorContract`): fake và provider thật chạy cùng bộ case.
 * Provider thật dựng với engine giả: kịch bản `ok` trả một JSON object, `garbage` không có JSON, `fail` thoát lỗi
 * với stderr "not logged in" (hoặc lỗi engine có `failDiagnostic` của subject), `hang` treo tới khi bị kill/huỷ.
 */
export function runAiProviderContract(name: string, options: { create: (scenario: AiContractScenario) => AiContractSubject | Promise<AiContractSubject> }): void {
  const request = (subject: AiContractSubject, extra: Partial<AiCallRequest> = {}): AiCallRequest => ({
    systemPrompt: SYSTEM_PROMPT,
    content: CONTENT,
    outputSchema: SCHEMA,
    ...(subject.credential ? { credential: subject.credential } : {}),
    ...extra,
  });
  const failureOf = async (p: Promise<unknown>): Promise<AiCallFailure> => {
    try {
      await p;
    } catch (e) {
      expect(e).toBeInstanceOf(AiCallFailure);
      return e as AiCallFailure;
    }
    throw new Error("call không ném lỗi");
  };

  describe(`AiProvider contract: ${name}`, () => {
    it("AC-8 trả { output, model }, provider có id", async () => {
      const subject = await options.create("ok");
      const { provider } = subject;
      expect(provider.id).not.toBe("");
      const r = await provider.call(request(subject));
      expect(r.output).not.toBeNull();
      expect(typeof r.output).toBe("object");
      expect(r.model === null || typeof r.model === "string").toBe(true);
    });

    it("AC-10 signal đã abort trước khi gọi → aborted, engine không được gọi", async () => {
      const subject = await options.create("ok");
      const { provider, engineCalls } = subject;
      const ac = new AbortController();
      ac.abort();
      const failure = await failureOf(provider.call(request(subject), { signal: ac.signal }));
      expect(failure.reason).toBe("aborted");
      expect(await engineCalls()).toBe(0);
    });

    it("AC-10 abort sau khi engine bắt đầu → aborted trong 2 giây, process giả đã chết", async () => {
      const subject = await options.create("hang");
      const { provider, engineCalls, engineGone } = subject;
      const ac = new AbortController();
      const pending = failureOf(provider.call(request(subject), { signal: ac.signal }));
      for (let i = 0; i < 100 && (await engineCalls()) === 0; i++) await new Promise((r) => setTimeout(r, 20));
      expect(await engineCalls()).toBe(1);
      const t0 = Date.now();
      ac.abort();
      const failure = await pending;
      expect(failure.reason).toBe("aborted");
      expect(Date.now() - t0).toBeLessThan(2000);
      if (engineGone) expect(await engineGone()).toBe(true);
    });

    it("AC-11 hết thời gian → timeout trong 3 giây", async () => {
      const subject = await options.create("hang");
      const t0 = Date.now();
      const failure = await failureOf(subject.provider.call(request(subject, { timeoutMs: 300 })));
      expect(failure.reason).toBe("timeout");
      expect(Date.now() - t0).toBeLessThan(3000);
    });

    it("AC-12 output hỏng → bad_output", async () => {
      const subject = await options.create("garbage");
      expect((await failureOf(subject.provider.call(request(subject)))).reason).toBe("bad_output");
    });

    it("AC-12 engine lỗi → process_failed, diagnostic chứa stderr, message không lộ nội dung", async () => {
      const subject = await options.create("fail");
      const failDiagnostic = subject.failDiagnostic ?? "not logged in";
      const failure = await failureOf(subject.provider.call(request(subject)));
      expect(failure.reason).toBe("process_failed");
      expect(failure.diagnostic).toContain(failDiagnostic);
      for (const secret of [CONTENT, SYSTEM_PROMPT, failDiagnostic, "npm test"]) expect(failure.message).not.toContain(secret);
    });
  });
}
