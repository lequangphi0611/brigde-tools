/** Ba câu đầu trang Tốc độ (226, mục UI "Câu chính", "Câu nên làm gì", "Câu mời thêm người"). */
import { joinNames } from "../errors/people.ts";
import { tellText, toldState } from "../told.ts";
import type { SpeedOverviewDto } from "./api.ts";
import { gbText, measuredText, numberText } from "./format.ts";
import { speedCopy as copy } from "./speed-copy.ts";
import { cpuRead, heavyReasons, noData, slowerThanUsual, slowRoutes, stalledToday, todayOf } from "./speed-logic.ts";

export type ToolName = (id: string) => string;

export function headlineText(data: SpeedOverviewDto, toolName: ToolName): string {
  const text = copy.headline;
  const { app, queue, services, machine } = data;
  if (noData(data)) return text.none;
  const slow = slowRoutes(data);
  const stuck = [...services.filter((s) => s.attention).map((s) => copy.services[s.service]), ...(queue.over ? [copy.inSentence.queue] : []), ...(app.over ? [copy.inSentence.app] : [])];
  if (stuck.length > 0) return text.stuck(joinNames(stuck), !app.over && slow.length === 0 && !stalledToday(data));
  const reason = heavyReasons(machine.recent)[0];
  if (reason !== undefined) return text.heavy(reason);
  if (slow.length > 0) return slow.length === 1 ? text.oneRoute(toolName(slow[0]!.tool)) : text.routes(slow.length);
  const { longestStallMs } = todayOf(app.days);
  if (stalledToday(data) && longestStallMs !== null) return text.stall(measuredText(longestStallMs));
  const slower = services.filter((s) => slowerThanUsual(s) !== null);
  if (slower.length > 0) return text.slower(joinNames(slower.map((s) => copy.services[s.service])));
  if (queue.paused) return text.paused;
  if (queue.later > 0) return text.later(numberText(queue.later));
  return cpuRead(machine.recent) ? text.light : text.lightUnread;
}

/** `null`: không có gì nên làm, ẩn câu. */
export function adviceText({ services, queue, today }: SpeedOverviewDto, viewer: string | null): string | null {
  const text = copy.advice;
  const sentences: string[] = [];
  if (services.filter((s) => s.attention).length >= 2) sentences.push(text.network);
  const hit = services.flatMap(({ service, outage }) => {
    if (outage === null || outage.directPeople < 2) return [];
    const state = toldState(outage.people, outage.told, viewer, today);
    const count = state.pending.length;
    return count === 0 ? [] : [{ service: copy.services[service], count, partial: state.told > 0 }];
  });
  const tell = tellText(hit);
  if (tell !== null) sentences.push(tell);
  const broken = queue.failed - queue.failedOwnKey;
  if (broken > 0 && queue.later === 0) sentences.push(text.failed(numberText(broken)));
  return sentences.length === 0 ? null : sentences.join(" ");
}

export function capacityText(data: SpeedOverviewDto): string {
  const text = copy.capacity;
  const { recent, before } = data.machine;
  if (noData(data)) return text.none;
  const reasons = heavyReasons(recent);
  if (reasons.length > 0) return text.heavy(joinNames(reasons));
  const { cpuPercent } = recent;
  if (cpuPercent === null) return text.unread;
  if (data.app.over) return text.appOver;
  if (stalledToday(data)) return text.stalled;
  const compared = before !== null && before.measuredDays > 0;
  const facts = [
    ...(compared ? [text.users(numberText(recent.users))] : []),
    text.cpu(`${numberText(cpuPercent)}%`),
    ...(recent.ramBytes === null ? [] : [text.ram(gbText(recent.ramBytes), recent.ramTotalBytes === null ? null : gbText(recent.ramTotalBytes))]),
  ].join(", ");
  return compared ? text.room(facts) : text.nothingToCompare(facts);
}

/** Dòng phụ dưới ba câu; `null` khi chưa có số đo nào. */
export const lagText = (data: SpeedOverviewDto): string | null => (noData(data) ? null : copy.lag);
