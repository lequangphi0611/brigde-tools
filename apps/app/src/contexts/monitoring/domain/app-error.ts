import type { AppErrorKind } from "../../../shared/ports/error-reporter.port.ts";
import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";

export type { AppErrorKind };

/** Một lỗi của app (221). Hai lỗi giống nhau ở mọi trường là cùng một lỗi lặp lại. `userId`, `tool` là dữ liệu mờ với context này. */
export interface AppError {
  /** `null` = không của ai (việc nền của app). */
  readonly userId: number | null;
  readonly tool: string;
  readonly kind: AppErrorKind;
  /** `mã` hoặc `mã:lý_do`, dựng bằng `errorCodeOf`. */
  readonly code: string;
  /** Đường khai báo của route, tên việc nền, hoặc vị trí trong file JS của web. */
  readonly source: string;
}

/** Dòng chi tiết: một lỗi và các lần lặp gần nhau của nó trong một ngày VN. Giờ là ISO UTC. */
export interface ErrorEvent extends AppError {
  readonly day: VnDate;
  readonly firstAt: string;
  readonly lastAt: string;
  readonly count: number;
}

/** Số lỗi theo ngày VN, người, tool, loại, mã. */
export interface ErrorDay {
  readonly day: VnDate;
  readonly userId: number | null;
  readonly tool: string;
  readonly kind: AppErrorKind;
  readonly code: string;
  readonly count: number;
}

/** Lặp lại trong khoảng này kể từ lần trước thì gộp vào cùng dòng chi tiết. */
export const ERROR_MERGE_MS = 10 * 60_000;
/** Số ngày giữ dòng chi tiết và số đếm (epic app-operations mục 4). */
export const ERROR_EVENT_RETENTION_DAYS = 30;
export const ERROR_DAY_RETENTION_DAYS = 365;
/** Số dòng chi tiết tối đa của một người trong một ngày; việc nền của app tính như một người. */
export const MAX_ERROR_EVENTS_PER_DAY = 300;

export const oldestKeptEventDay = (today: VnDate): VnDate => addVnDays(today, -ERROR_EVENT_RETENTION_DAYS);
export const oldestKeptErrorDay = (today: VnDate): VnDate => addVnDays(today, -ERROR_DAY_RETENTION_DAYS);

const CODE = /^[a-z][a-z0-9_]{0,59}$/;

/** Mã để lưu. Thứ không đúng dạng mã thì không lưu: mã thành `unknown`, lý do thì bỏ. Nhờ vậy nội dung không lọt vào đây được. */
export const errorCodeOf = (code: string, detail?: string): string =>
  (CODE.test(code) ? code : "unknown") + (detail !== undefined && CODE.test(detail) ? `:${detail}` : "");

/** Khoá gộp: hai lỗi cùng khoá là cùng một lỗi. */
export const errorKeyOf = (e: AppError): string => JSON.stringify([e.userId, e.tool, e.kind, e.code, e.source]);
