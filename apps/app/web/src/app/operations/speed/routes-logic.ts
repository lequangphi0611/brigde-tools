/** Bảng Việc chậm nhiều nhất và nội dung chép gửi người viết app (226, mục UI "Việc chậm"). */
import { fullDay } from "../errors/time-text.ts";
import type { SpeedOverviewDto } from "./api.ts";
import { measuredText, numberText, percentText } from "./format.ts";
import { speedCopy } from "./speed-copy.ts";
import { todayOf } from "./speed-logic.ts";

const copy = speedCopy.report;

export function routesCopyText({ today, thresholds, app }: SpeedOverviewDto, toolName: (id: string) => string): string {
  const { stalls, longestStallMs } = todayOf(app.days);
  const lines = app.routes.flatMap((r, i) => [
    `${i + 1}. ${r.route}`,
    copy.tool(toolName(r.tool), r.tool),
    copy.slow(numberText(r.slow), numberText(r.requests), percentText(r.percent, r.over, thresholds.slowPercent), r.over),
    copy.times(measuredText(r.averageMs), measuredText(r.longestMs)),
  ]);
  return [
    copy.title(fullDay(today), measuredText(thresholds.slowMs)),
    ...(stalls > 0 && longestStallMs !== null ? [copy.stalls(numberText(stalls), measuredText(longestStallMs))] : []),
    ...lines,
    ...(app.moreRoutes > 0 ? [copy.more(app.moreRoutes)] : []),
  ].join("\n");
}
