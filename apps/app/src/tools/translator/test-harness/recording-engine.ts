import type { TranslateOptions, TranslationRequest, TranslationResult, Translator } from "@app/core-translate";
import type { TranslationProviderId } from "../contexts/translation/domain/translation-provider.ts";

/** Một lần engine dịch được gọi ở chế độ fake (071, D-9): `model` là model của key đã dùng với `anthropic-api` (116: theo người yêu cầu của job), `null` với `claude-cli`. */
export interface EngineCall {
  provider: TranslationProviderId;
  model: string | null;
}

/** Sổ lần gọi engine theo thứ tự, đọc qua `GET /__test__/translator/engine-calls`; `/reset` xoá. Không giữ token hay URL. */
export class EngineCallLog {
  private calls: EngineCall[] = [];

  record(call: EngineCall): void {
    this.calls.push({ provider: call.provider, model: call.model });
  }

  list(): EngineCall[] {
    return this.calls.map((c) => ({ ...c }));
  }

  reset(): void {
    this.calls = [];
  }
}

/**
 * Engine giả của một provider (071, D-9): ghi lần gọi vào `EngineCallLog` **trước** khi chuyển cho translator bên trong (thường là
 * `ScriptedTranslator` dùng chung cho cả hai provider), nên lần gọi bị lỗi nạp hay đang `hold` vẫn được ghi. Đặt bên trong
 * `CachingTranslator`: lần trúng cache toàn bộ không gọi tới đây nên không ghi.
 */
export class RecordingEngine implements Translator {
  constructor(
    private readonly provider: TranslationProviderId,
    private readonly model: string | null,
    private readonly inner: Translator,
    private readonly log: EngineCallLog,
  ) {}

  translate(request: TranslationRequest, options?: TranslateOptions): Promise<TranslationResult> {
    this.log.record({ provider: this.provider, model: this.model });
    return this.inner.translate(request, options);
  }
}
