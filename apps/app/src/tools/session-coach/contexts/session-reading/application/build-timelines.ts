import type { ReviewCandidate, SessionTimeline, WorkBaseline, WorkItem } from "../../../shared/timeline/session-timeline.ts";
import { suggestHookRuns, type HookRunSuggestion } from "../domain/hook-run-suggestion.ts";
import type { SessionSource } from "../domain/session-source.ts";
import { TimelineCollector } from "../domain/timeline-collector.ts";
import type { HookRunRule } from "../domain/tool-refusal.ts";
import { baselineOf, reviewCandidates } from "../domain/work-baseline.ts";
import { PrivateNames } from "../domain/work-command.ts";
import { workItems } from "../domain/work-items.ts";
import type { ReadOptions, ReadSessionSource, SourceReport } from "./read-session-source.ts";

export interface BuildOptions extends Omit<ReadOptions, "onEvent" | "onMessage" | "onOlderMessage"> {
  readonly hookRules?: readonly HookRunRule[];
  /** Giờ thật, epoch ms: để biết session nào đã xong. */
  readonly today: number;
  /** Bên khác cùng nghe một lần đọc (hồ sơ session, 212). */
  readonly alsoEvent?: ReadOptions["onEvent"];
}

export interface BuiltTimelines {
  readonly source: SourceReport;
  readonly timelines: readonly SessionTimeline[];
  readonly items: readonly WorkItem[];
  readonly baseline: WorkBaseline;
  /** Đáng soi nhất đứng trước. Trống là "không có gì nổi lên", không phải lỗi. */
  readonly candidates: readonly ReviewCandidate[];
  /** Chữ thô: chỉ hiện trên máy của admin, không lưu, không log, không gửi AI. */
  readonly local: {
    /** `#băm` trong nhãn → tên thật. */
    readonly names: ReadonlyMap<string, string>;
    readonly hookSuggestions: readonly HookRunSuggestion[];
  };
}

/**
 * Đọc một nguồn và dựng dòng thời gian của mọi session (211): không AI, không gửi gì ra ngoài. Đọc dở (`source.status` khác `ok`) thì vẫn trả
 * phần đã có; mức thường gặp khi đó chỉ tính trên phần ấy.
 */
export class BuildTimelines {
  private readonly reader: ReadSessionSource;

  constructor(reader: ReadSessionSource) {
    this.reader = reader;
  }

  async run(source: SessionSource, o: BuildOptions): Promise<BuiltTimelines> {
    const { hookRules, today, alsoEvent, ...read } = o;
    const names = new PrivateNames();
    const collector = new TimelineCollector(names, hookRules);
    const report = await this.reader.run(source, { ...read, onMessage: (from, c) => collector.takeMessage(from, c), onEvent: (e, c) => {
        collector.take(e, c);
        alsoEvent?.(e, c);
      }, onOlderMessage: (c) => collector.takeOlder(c) });
    const { timelines, branches, hookTexts } = collector.finish();
    const items = workItems(timelines, branches);
    const baseline = baselineOf(timelines, items, today);
    return {
      source: report,
      timelines,
      items,
      baseline,
      candidates: reviewCandidates(timelines, items, baseline, today),
      local: { names: names.all(), hookSuggestions: suggestHookRuns(hookTexts) },
    };
  }
}
