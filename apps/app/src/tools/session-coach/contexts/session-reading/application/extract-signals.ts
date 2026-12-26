import type { SessionSource } from "../domain/session-source.ts";
import { SignalCollector, type Extraction, type IsExcluded } from "../domain/signal-collector.ts";
import type { ReadOptions, ReadSessionSource, SourceReport } from "./read-session-source.ts";

export interface ExtractOptions extends Omit<ReadOptions, "onEvent"> {
  /** `true` thì sự kiện đó không thành tín hiệu và không vào số đếm nào của tín hiệu. */
  readonly isExcluded?: IsExcluded;
}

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
    const { isExcluded, ...read } = o;
    const collector = new SignalCollector(isExcluded);
    const report = await this.reader.run(source, { ...read, onEvent: (event, context) => collector.take(event, context) });
    return { source: report, ...collector.finish() };
  }
}
