import type { SessionSource } from "../domain/session-source.ts";
import { SignalCollector, type CollectorOptions, type Extraction } from "../domain/signal-collector.ts";
import type { ReadOptions, ReadSessionSource, SourceReport } from "./read-session-source.ts";

/** `isExcluded` trả `true` thì sự kiện đó không thành tín hiệu và không vào số đếm nào của tín hiệu. */
export interface ExtractOptions extends Omit<ReadOptions, "onEvent">, CollectorOptions {}

export interface ExtractedSource extends Extraction {
  readonly source: SourceReport;
}

/** Đọc một nguồn và rút tín hiệu đã che (201). Dừng giữa chừng thì vẫn trả phần đã đọc, `source.status` nói vì sao. */
export class ExtractSignals {
  private readonly reader: ReadSessionSource;

  constructor(reader: ReadSessionSource) {
    this.reader = reader;
  }

  async run(source: SessionSource, o: ExtractOptions): Promise<ExtractedSource> {
    const { isExcluded, hookRules, ...read } = o;
    const collector = new SignalCollector({ ...(isExcluded === undefined ? {} : { isExcluded }), ...(hookRules === undefined ? {} : { hookRules }) });
    const report = await this.reader.run(source, { ...read, onEvent: (event, context) => collector.take(event, context) });
    return { source: report, ...collector.finish() };
  }
}
