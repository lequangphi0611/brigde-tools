/** Biểu đồ 7 ngày của từng chỗ (226, mục UI "Biểu đồ"). Khung luôn bằng 3 lần ngưỡng nên đường ngưỡng của mọi biểu đồ ở cùng một chỗ. */
import { joinNames } from "../errors/errors-logic.ts";
import { dayMonth, timeOf } from "../errors/time-text.ts";
import type { AppDayDto, QueueDto, ServiceDayDto, ServiceDto, SpeedThresholds } from "./api.ts";
import { numberText, percentText, queueWaitText } from "./format.ts";
import { speedCopy } from "./speed-copy.ts";

const copy = speedCopy.chart;
const FRAME_TIMES = 3;

export interface ChartColumn {
  readonly day: string;
  readonly label: string;
  /** Số thật ghi dưới cột. */
  readonly value: string;
  /** 0–1 so với khung; `null` là không có số đo. */
  readonly height: number | null;
  readonly over: boolean;
  /** Câu của trình đọc màn hình. */
  readonly sr: string;
}

export interface Chart {
  readonly captions: readonly string[];
  readonly columns: readonly ChartColumn[];
}

const heightOf = (value: number, limit: number): number => Math.min(value / (FRAME_TIMES * limit), 1);
const overText = (over: boolean): string => (over ? copy.over : "");

/** `null`: cả 7 ngày không có số đo. */
function chartOf<D extends { readonly day: string; readonly over: boolean }>(
  days: readonly D[],
  captions: readonly string[],
  measured: (day: D) => number | null,
  limit: number,
  column: (day: D, value: number, label: string) => { readonly value: string; readonly sr: string },
): Chart | null {
  if (days.every((d) => measured(d) === null)) return null;
  return {
    captions,
    columns: days.map((d, i) => {
      const label = i === days.length - 1 ? copy.today : dayMonth(d.day);
      const value = measured(d);
      const text = value === null ? { value: copy.noValue, sr: copy.noData(label) } : column(d, value, label);
      return { day: d.day, label, ...text, height: value === null ? null : heightOf(value, limit), over: d.over };
    }),
  };
}

/** Có hỏng nhưng chưa đủ 3 lần để tính tỷ lệ: ghi số lần thay vì "0%". */
const tooFewFailures = (d: ServiceDayDto): boolean => d.percent === 0 && d.failed > 0 && d.failed < 3;

export function serviceChart({ days }: ServiceDto, { failedPercent }: SpeedThresholds): Chart | null {
  const captions = [copy.serviceCaption(failedPercent), ...(days.some(tooFewFailures) ? [copy.fewFailuresCaption] : [])];
  return chartOf(days, captions, (d) => d.percent, failedPercent, (d, percent, label) => {
    if (tooFewFailures(d)) return { value: copy.times(d.failed), sr: copy.fewFailures(label, d.failed) };
    const value = percentText(percent, d.over, failedPercent);
    if (d.worstHour !== null) return { value, sr: copy.worstHour(label, value, Number(timeOf(d.worstHour).slice(0, 2)), overText(d.over)) };
    return { value, sr: percent > 0 ? copy.wholeDay(label, value, overText(d.over)) : copy.plain(label, value, overText(d.over)) };
  });
}

export function queueChart({ days }: QueueDto, { waitMinutes }: SpeedThresholds): Chart | null {
  return chartOf(days, [copy.queueCaption(waitMinutes)], (d) => (d.longestWaitMs === null ? null : d.longestWaitMs / 60_000), waitMinutes, (d, minutes, label) => {
    const ms = d.longestWaitMs!;
    const text = queueWaitText(ms, d.over, waitMinutes);
    // Dưới cột hẹp nên rút gọn "chưa tới 1 phút" và "hơn N phút".
    return { value: minutes < 1 ? copy.underMinute : text.replace(/^hơn /, ">"), sr: copy.plain(label, text, overText(d.over)) };
  });
}

export function appChart(days: readonly AppDayDto[], { slowPercent }: SpeedThresholds): Chart | null {
  // Trên đường mà chưa vượt: server còn đòi đủ 10 request chậm.
  const aboveLine = (d: AppDayDto): boolean => !d.over && d.slow * 100 > slowPercent * d.requests;
  const above = days.flatMap((d, i) => (aboveLine(d) ? [i === days.length - 1 ? copy.today : dayMonth(d.day)] : []));
  // "Hôm nay" không đứng đầu câu thì viết thường.
  const named = above.map((label, i) => (i > 0 && label === copy.today ? label.toLowerCase() : label));
  const captions = [copy.appCaption(slowPercent), ...(above.length > 0 ? [copy.aboveLine(joinNames(named))] : [])];
  return chartOf(days, captions, (d) => d.percent, slowPercent, (d, percent, label) => {
    const value = percentText(percent, d.over, slowPercent);
    return { value, sr: copy.appDay(label, value, numberText(d.slow), d.over ? copy.over : aboveLine(d) ? copy.appTooFew : "") };
  });
}
