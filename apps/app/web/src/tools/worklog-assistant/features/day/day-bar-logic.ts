import { copy } from "./day-copy.ts";
import { addDays, dayLabel, isCalendarDay, MIN_DAY } from "./day-logic.ts";

/** Nút ngày trước/sau: bật thì có ngày đích và `aria-label` đầy đủ ("Ngày trước: Thứ Năm, 10/12/2026"); vô hiệu thì không có `aria-label`. */
export type DayStep = { readonly enabled: false } | { readonly enabled: true; readonly date: string; readonly ariaLabel: string };

export interface DayBarView {
  /** Chữ của h2: "<Thứ>, DD/MM/YYYY", hoặc "Hôm nay" khi chưa biết ngày. */
  readonly label: string;
  /** Hiện nhãn "Hôm nay" cạnh nhãn ngày: chỉ khi ngày đang xem = `today` của server. */
  readonly isToday: boolean;
  readonly prev: DayStep;
  readonly next: DayStep;
  readonly today: { readonly enabled: boolean };
  /** Ô `type="date"`: `value` rỗng khi chưa biết ngày; `max` chỉ khi biết `today` của server. */
  readonly picker: { readonly enabled: boolean; readonly value: string; readonly max?: string };
  /** `YYYY-MM` của ngày đang xem cho link "Xem lịch" (091): ngày của kết quả, không có thì `?date=` hợp lệ; không biết ngày → vắng. */
  readonly calendarMonth?: string;
  /** Ngày đang xem cho link "Soạn bằng chat" (095): như `calendarMonth` nhưng cả ngày; không biết ngày → vắng (link không có `date`). */
  readonly chatDate?: string;
}

export interface DayBarInput {
  /** `?date=` của URL (chuỗi nguyên văn), vắng = hôm nay của server. */
  readonly urlDate: string | undefined;
  /** `{ date, today }` của lần đọc thành công đang hiện (ready/empty), không có thì `null`. */
  readonly known: { readonly date: string; readonly today: string } | null;
  /** Đang đọc (lần đầu, đổi ngày, Làm mới, Thử lại): mọi nút ngày và ô chọn ngày vô hiệu (GATE 2 làm rõ 1). */
  readonly reading: boolean;
}

const OFF = { enabled: false } as const;

function step(date: string, ariaOf: (label: string) => string): DayStep {
  return { enabled: true, date, ariaLabel: ariaOf(dayLabel(date)) };
}

/**
 * Luật thanh ngày (mục UI, "Luật thanh ngày"). Biết kết quả: "Ngày trước" bật trừ ở 01/01/2000, "Ngày sau" và "Hôm nay" vô hiệu khi đang ở
 * hôm nay, ô chọn ngày có `max` = hôm nay. Chưa biết (đang đọc, lỗi 422 không có `today`): có `?date=` thì ba nút bật (tính từ ngày của URL)
 * và ô chọn ngày không có `max`; không có `date` thì chỉ ô chọn ngày bật.
 */
export function dayBar({ urlDate, known, reading }: DayBarInput): DayBarView {
  if (known !== null) {
    const { date, today } = known;
    return {
      label: dayLabel(date),
      isToday: date === today,
      prev: reading || date <= MIN_DAY ? OFF : step(addDays(date, -1), copy.prevAria),
      next: reading || date >= today ? OFF : step(addDays(date, 1), copy.nextAria),
      today: { enabled: !reading && date !== today },
      picker: { enabled: !reading, value: date, max: today },
      calendarMonth: date.slice(0, 7),
      chatDate: date,
    };
  }
  if (urlDate !== undefined && isCalendarDay(urlDate)) {
    return {
      label: dayLabel(urlDate),
      isToday: false,
      prev: reading || urlDate <= MIN_DAY ? OFF : step(addDays(urlDate, -1), copy.prevAria),
      next: reading ? OFF : step(addDays(urlDate, 1), copy.nextAria),
      today: { enabled: !reading },
      picker: { enabled: !reading, value: urlDate },
      calendarMonth: urlDate.slice(0, 7),
      chatDate: urlDate,
    };
  }
  return {
    label: copy.today,
    isToday: false,
    prev: OFF,
    next: OFF,
    // `?date=` sai dạng (chỉ gặp khi app lỗi, server trả `invalid_date` cho mọi ngày sai): vẫn cho về hôm nay.
    today: { enabled: !reading && urlDate !== undefined },
    picker: { enabled: !reading, value: "" },
  };
}

/** `?date=` đã qua `validateSearch` → chuỗi gửi server (số/boolean do bộ phân tích search đọc từ URL đổi lại thành chuỗi). */
export function dayParamOf(date: string | number | boolean | undefined): string | undefined {
  return date === undefined ? undefined : String(date);
}

/** Giá trị của ô chọn ngày đủ để điều hướng (`YYYY-MM-DD`; trình duyệt cho chuỗi rỗng khi người dùng xoá dở). */
export function pickedDay(value: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}
