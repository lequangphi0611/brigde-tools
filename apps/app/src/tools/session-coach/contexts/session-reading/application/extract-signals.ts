import type { SessionSource } from "../domain/session-source.ts";
import { SignalCollector, type Extraction } from "../domain/signal-collector.ts";
import type { ReadOptions, ReadSessionSource, SourceReport } from "./read-session-source.ts";

export interface ExtractOptions extends Omit<ReadOptions, "onEvent"> {
  /** Nhận tên thư mục dự án; `true` thì không sự kiện nào của dự án thành tín hiệu. */
  readonly isExcluded?: (project: string) => boolean;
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
