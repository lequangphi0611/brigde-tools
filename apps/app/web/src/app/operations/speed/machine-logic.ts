/** Bảng Máy chủ: tuần này cạnh tuần của 30 ngày trước (226, mục UI "Máy chủ"). */
import { clockText, dayMonth } from "../errors/time-text.ts";
import type { MachinePeriodDto, SpeedOverviewDto } from "./api.ts";
import { gbText, numberText } from "./format.ts";
import { speedCopy } from "./speed-copy.ts";

const copy = speedCopy.machine;
/** Đủ chừng này ngày số đo mỗi khoảng thì mới so chắc. */
const ENOUGH_DAYS = 4;
const WEEK_DAYS = 7;

export type Metric = keyof typeof copy.metrics;

export interface MachineCell {
  readonly value: string;
  /** Dòng nhỏ dưới số (chỉ CPU). */
  readonly detail: string | null;
}

export interface MachineRow {
  readonly metric: Metric;
  readonly label: string;
  /** `null`: bảng không có cột khoảng trước. */
  readonly before: MachineCell | null;
  readonly recent: MachineCell;
  /** `null`: chỉ số này không có giới hạn; "–" là chưa đọc được. */
  readonly limit: string | null;
  readonly limitBefore: string | null;
}

export interface ColumnHead {
  readonly text: string;
  readonly sub: string | null;
}

export interface MachineView {
  readonly beforeHead: ColumnHead | null;
  readonly recentHead: ColumnHead;
  readonly rows: readonly MachineRow[];
  readonly notEnough: { readonly title: string; readonly body: string } | null;
  readonly notes: readonly string[];
}

const orNone = (n: number | null, text: (n: number) => string): string => (n === null ? copy.none : text(n));
const percent = (n: number): string => `${numberText(n)}%`;
const daysSub = ({ measuredDays }: MachinePeriodDto): string | null => (measuredDays >= WEEK_DAYS ? null : measuredDays === 0 ? copy.unmeasured : copy.fewDays(measuredDays));

function cell(metric: Metric, period: MachinePeriodDto, today: string): MachineCell {
  const plain = (value: string): MachineCell => ({ value, detail: null });
  switch (metric) {
    case "users":
      return plain(numberText(period.users));
    case "together":
      return plain(numberText(period.together));
    case "cpu": {
      const { cpuPercent, cpuPeakAt, cpuUsualPercent } = period;
      const detail = [...(cpuPeakAt === null ? [] : [copy.peakAt(clockText(cpuPeakAt, today))]), ...(cpuUsualPercent === null ? [] : [copy.usual(percent(cpuUsualPercent))])].join(". ");
      return { value: orNone(cpuPercent, percent), detail: detail === "" ? null : detail };
    }
    case "ram":
      return plain(orNone(period.ramBytes, gbText));
    case "app-ram":
      return plain(orNone(period.appRamBytes, gbText));
    case "disk":
      return plain(orNone(period.diskFreeBytes, gbText));
  }
}

const LIMITED: ReadonlySet<Metric> = new Set(["cpu", "ram", "disk"]);
/** Giới hạn của máy trong một khoảng; `null` là chưa đọc được. */
function limitOf(metric: Metric, period: MachinePeriodDto): string | null {
  if (metric === "cpu") return "100%";
  const bytes = metric === "ram" ? period.ramTotalBytes : metric === "disk" ? period.diskTotalBytes : null;
  return bytes === null ? null : gbText(bytes);
}

export function machineView({ recent, before }: SpeedOverviewDto["machine"], today: string): MachineView {
  // Khoảng trước không có ngày nào có số đo thì không có gì để đặt cạnh.
  const compared = before !== null && before.measuredDays > 0 ? before : null;
  const rows = (Object.keys(copy.metrics) as Metric[]).map((metric): MachineRow => {
    const limit = limitOf(metric, recent);
    const old = compared === null ? null : limitOf(metric, compared);
    return {
      metric,
      label: copy.metrics[metric],
      before: compared === null ? null : cell(metric, compared, today),
      recent: cell(metric, recent, today),
      limit: LIMITED.has(metric) ? (limit ?? copy.none) : null,
      limitBefore: old !== null && limit !== null && old !== limit ? copy.limitBefore(old) : null,
    };
  });
  const range = before === null ? null : ([dayMonth(before.from), dayMonth(before.to)] as const);
  const notEnough =
    before === null || range === null
      ? { title: copy.notEnoughTitle, body: copy.notEnough }
      : compared === null
        ? { title: copy.nothingTitle, body: copy.nothing(...range) }
        : null;
  const notes = [
    ...(rows.some((r) => r.limitBefore !== null) ? [copy.changed] : []),
    ...(compared !== null && Math.min(compared.measuredDays, recent.measuredDays) < ENOUGH_DAYS ? [copy.fewMeasured] : []),
    copy.noForecast,
  ];
  return {
    beforeHead: compared === null || range === null ? null : { text: copy.columns.before(...range), sub: daysSub(compared) },
    recentHead: { text: copy.columns.recent, sub: daysSub(recent) },
    rows,
    notEnough,
    notes,
  };
}
