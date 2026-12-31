import { parseDurationInput } from "../../shared/duration-logic.ts";
import type { AutoLogDay, AutoLogScheduleDto, AutoLogWhen } from "./api.ts";
import { copy } from "./auto-log-copy.ts";
import { minutesText } from "./time-logic.ts";

/** Form và các câu của khối "Tự log lên Jira" (205). Thuần. */

export const MIN_THRESHOLD_MINUTES = 30;
export const MAX_THRESHOLD_MINUTES = 720;

export interface TimeOfDay {
  readonly time: string;
  readonly when: AutoLogWhen;
}

/** `key` ổn định cho hàng "Riêng": đổi thứ không dựng lại hàng. */
export type OwnDay = AutoLogDay & { readonly key: number };

export interface ScheduleForm extends TimeOfDay {
  /** Thứ được tự log, tăng dần. */
  readonly selected: readonly number[];
  /** Giờ riêng theo thứ. */
  readonly exceptions: readonly OwnDay[];
  readonly threshold: string;
}

const same = (a: TimeOfDay, b: TimeOfDay): boolean => a.time === b.time && a.when === b.when;

/** Nhóm giờ có nhiều thứ nhất là giờ chung (bằng nhau thì nhóm có thứ sớm nhất), còn lại là "Riêng". */
function splitDays(days: readonly AutoLogDay[]): { readonly common: TimeOfDay; readonly exceptions: readonly AutoLogDay[] } {
  const sorted = [...days].sort((a, b) => a.weekday - b.weekday);
  let common: TimeOfDay = sorted[0] ?? { time: "10:00", when: "next_workday" };
  let best = 0;
  for (const d of sorted) {
    const n = sorted.filter((x) => same(x, d)).length;
    if (n > best) {
      best = n;
      common = d;
    }
  }
  return { common: { time: common.time, when: common.when }, exceptions: sorted.filter((d) => !same(d, common)) };
}

export function formOf(days: readonly AutoLogDay[], thresholdMinutes: number): ScheduleForm {
  const { common, exceptions } = splitDays(days);
  return { ...common, selected: days.map((d) => d.weekday).sort((a, b) => a - b), exceptions: exceptions.map((e) => ({ ...e, key: e.weekday })), threshold: minutesText(thresholdMinutes) };
}

export function daysOfForm(form: ScheduleForm): AutoLogDay[] {
  return form.selected.map((weekday) => {
    const own = form.exceptions.find((e) => e.weekday === weekday);
    return { weekday, time: (own ?? form).time, when: (own ?? form).when };
  });
}

/** Phút của ngưỡng, `null` khi ngoài khoảng 30m tới 12h hoặc không đọc được. */
export function thresholdOf(text: string): number | null {
  const r = parseDurationInput(text);
  return r.ok && r.minutes !== null && r.minutes >= MIN_THRESHOLD_MINUTES && r.minutes <= MAX_THRESHOLD_MINUTES ? r.minutes : null;
}

/** Đủ để gửi: có ít nhất một thứ, mọi giờ đã nhập, ngưỡng trong khoảng. */
export function changeOfForm(form: ScheduleForm): { readonly days: AutoLogDay[]; readonly thresholdMinutes: number } | null {
  const thresholdMinutes = thresholdOf(form.threshold);
  const days = daysOfForm(form);
  return thresholdMinutes === null || days.length === 0 || days.some((d) => d.time === "") ? null : { days, thresholdMinutes };
}

export const sameForm = (a: ScheduleForm, b: ScheduleForm): boolean => a.threshold === b.threshold && JSON.stringify(daysOfForm(a)) === JSON.stringify(daysOfForm(b));

export function toggleDay(form: ScheduleForm, weekday: number): ScheduleForm {
  if (!form.selected.includes(weekday)) return { ...form, selected: [...form.selected, weekday].sort((a, b) => a - b) };
  return { ...form, selected: form.selected.filter((d) => d !== weekday), exceptions: form.exceptions.filter((e) => e.weekday !== weekday) };
}

/** Thứ đang chọn đầu tiên chưa có giờ riêng; `undefined` = hết. */
export const freeDay = (form: ScheduleForm): number | undefined => form.selected.find((d) => !form.exceptions.some((e) => e.weekday === d));

/** "Giờ riêng cho một ngày": không tự bật thêm thứ. */
export function addException(form: ScheduleForm): ScheduleForm {
  const weekday = freeDay(form);
  if (weekday === undefined) return form;
  const key = Math.max(7, ...form.exceptions.map((e) => e.key)) + 1;
  return { ...form, exceptions: [...form.exceptions, { key, weekday, time: form.time, when: form.when }] };
}

export function changeException(form: ScheduleForm, weekday: number, patch: Partial<AutoLogDay>): ScheduleForm {
  const exceptions = form.exceptions.map((e) => (e.weekday === weekday ? { ...e, ...patch } : e));
  const next = patch.weekday ?? weekday;
  return { ...form, exceptions, selected: form.selected.includes(next) ? form.selected : toggleDay(form, next).selected };
}

export const removeException = (form: ScheduleForm, weekday: number): ScheduleForm => ({ ...form, exceptions: form.exceptions.filter((e) => e.weekday !== weekday) });

/** "T2 tới T6, T7": dãy liền từ ba thứ trở lên thì gộp. */
export function dayListText(weekdays: readonly number[]): string {
  const sorted = [...weekdays].sort((a, b) => a - b);
  const name = (d: number): string => copy.shortDays[d - 1]!;
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (sorted[j + 1] === sorted[j]! + 1) j += 1;
    if (j - i >= 2) parts.push(copy.range(name(sorted[i]!), name(sorted[j]!)));
    else parts.push(...sorted.slice(i, j + 1).map(name));
    i = j + 1;
  }
  return parts.join(", ");
}

/** Các nhóm thứ cùng một giờ riêng, theo thứ sớm nhất. */
function exceptionTexts(exceptions: readonly AutoLogDay[]): string[] {
  const out: string[] = [];
  const left = [...exceptions];
  while (left.length > 0) {
    const first = left[0]!;
    const group = left.filter((e) => same(e, first));
    for (const e of group) left.splice(left.indexOf(e), 1);
    out.push(copy.summary.exception(dayListText(group.map((e) => e.weekday)), first.time, copy.when[first.when]));
  }
  return out;
}

/** Câu tóm tắt giờ đã đặt; `consent` = câu đứng trên lời đồng ý ở bảng nháp ("khi ngày đủ", không dấu chấm khi không có giờ riêng). */
export function summaryText(schedule: Pick<AutoLogScheduleDto, "days" | "thresholdMinutes">, variant: "summary" | "consent" = "summary"): string {
  const { common, exceptions } = splitDays(schedule.days);
  const main = copy.summary[variant === "summary" ? "main" : "consent"](
    dayListText(schedule.days.map((d) => d.weekday)),
    common.time,
    copy.when[common.when],
    minutesText(schedule.thresholdMinutes),
  );
  if (exceptions.length === 0) return main;
  return [variant === "summary" ? main : `${main}.`, ...exceptionTexts(exceptions)].join(" ");
}

/** AC-6: thứ đặt "cùng ngày" mà giờ hẹn không sau giờ nhắc sớm nhất thì tới lúc nhắc đã tự log rồi. */
export function reminderWarnings(form: ScheduleForm, reminderTimes: readonly string[]): string[] {
  const first = [...reminderTimes].sort()[0];
  if (first === undefined) return [];
  const sameDay = daysOfForm(form).filter((d) => d.when === "same_day" && d.time !== "" && d.time <= first);
  const early = sameDay.filter((d) => d.time < first).map((d) => d.weekday);
  const exact = sameDay.filter((d) => d.time === first).map((d) => d.weekday);
  return [
    ...(early.length > 0 ? [copy.settings.before(dayListText(early), first)] : []),
    ...(exact.length > 0 ? [copy.settings.at(dayListText(exact), first)] : []),
  ];
}

export type SettingsState = "loading" | "load_error" | "not_connected" | "connection_lost" | "first" | "dirty" | "on" | "off";

export function settingsStateOf(schedule: AutoLogScheduleDto | undefined, loadFailed: boolean, editing: boolean): SettingsState {
  if (schedule === undefined) return loadFailed ? "load_error" : "loading";
  const connected = schedule.connection === "connected";
  if (!connected && !schedule.enabled) return "not_connected";
  if (!schedule.enabled && !schedule.everEnabled) return "first";
  if (editing) return "dirty";
  if (!connected) return "connection_lost";
  return schedule.enabled ? "on" : "off";
}
