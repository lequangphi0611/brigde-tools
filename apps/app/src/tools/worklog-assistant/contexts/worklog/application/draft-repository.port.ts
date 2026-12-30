import type { VnDate } from "../domain/vn-date.ts";
import type { DraftEntry, DraftEntryWrite } from "../domain/worklog-draft.ts";

/** Nháp mới của một ngày cần ghi (095 D-9): toàn bộ dòng của ngày theo thứ tự, phiên bản mới. */
export interface DraftDayWrite {
  readonly date: VnDate;
  readonly version: number;
  /** `id: null` = dòng mới (DB cấp id); dòng của ngày này không có trong danh sách bị xoá. */
  readonly entries: readonly DraftEntryWrite[];
}

/**
 * Nháp log work theo (người, ngày) (095 D-9). Đồng bộ (SQLite). Chỉ dữ liệu của `ownerUserId` được truyền vào: người gọi luôn là người dùng
 * hiện tại, mọi câu SQL lọc theo chủ. Đọc nhiều bảng cần nhất quán → gọi trong một `UnitOfWork.run`. `aiOrigin` đọc ra chỉ kiểm cấu trúc;
 * JSON hỏng → `StorageError("corrupt")`.
 */
export interface DraftRepository {
  /** Phiên bản của từng ngày; ngày chưa có nháp → 0. */
  versionsOf(ownerUserId: number, dates: readonly VnDate[]): Map<VnDate, number>;
  /** Dòng nháp của người này trong `[from, to]`, theo ngày rồi `position`, `id`. */
  entriesBetween(ownerUserId: number, from: VnDate, to: VnDate): DraftEntry[];
  /** Dòng nháp của người này ở các ngày cho trước, theo ngày rồi `position`, `id`. */
  entriesOfDates(ownerUserId: number, dates: readonly VnDate[]): DraftEntry[];
  /** (207) Một dòng nháp theo id, ở bất kỳ ngày nào; không còn hoặc không thuộc người này → `null`. */
  entryOf(ownerUserId: number, entryId: number): DraftEntry | null;
  /**
   * Ghi nháp mới của các ngày (gọi trong transaction): sửa dòng có `id` (kể cả đổi ngày), thêm dòng `id: null`, xoá dòng của mỗi ngày không
   * còn trong danh sách của ngày đó, đặt phiên bản. Dòng có `id` phải thuộc người này (bên gọi đã kiểm). Trả id của mọi dòng theo đúng thứ tự
   * `days[i].entries[j]`. `at`: ISO UTC từ `Clock`.
   */
  writeDays(ownerUserId: number, days: readonly DraftDayWrite[], at: string): number[][];
  /** (205) Đặt dấu giữ lại cho các dòng của người này; dòng không thuộc người này không đổi. Không đổi phiên bản hay `updated_at` của ngày. */
  setHeld(ownerUserId: number, entryIds: readonly number[], held: boolean): void;
  /** (206) Đặt phiên bản và lúc lưu của một ngày đã có nháp mà không đổi dòng nào (sắp gửi một dòng của ngày đó lên Jira). */
  setVersion(ownerUserId: number, date: VnDate, version: number, at: string): void;
  /** (206) Số dòng của một ngày; không đọc nội dung nên vẫn đếm được khi có dòng hỏng. */
  countOf(ownerUserId: number, date: VnDate): number;
  /** (206) Đặt dấu chưa rõ đã ghi lên Jira cho các dòng của người này. Như `setHeld`: không đổi phiên bản hay `updated_at` của ngày. */
  /** `sentTicket`: ticket đã gửi; vắng = ticket đang có trên dòng. Bỏ dấu thì bỏ luôn ticket. */
  setUncertain(ownerUserId: number, entryIds: readonly number[], uncertain: boolean, sentTicket?: string | null): void;
  /** (206) Lần cuối nội dung nháp của ngày đổi (ISO UTC), kể cả khi app gửi một dòng của ngày lên Jira; ngày chưa từng có nháp → `null`. */
  savedAtOf(ownerUserId: number, date: VnDate): string | null;
  /**
   * 096 D-9: xoá một dòng nháp đã log (gọi trong transaction, cùng `recordLogged`) và đặt phiên bản của ngày đó thành `version` (bên gọi
   * truyền phiên bản ban đầu + 1 cho mọi dòng đã log của ngày trong lô: phiên bản tăng đúng một lần mỗi ngày mỗi lô). Trả `false` khi dòng
   * không còn hoặc không thuộc người này (không đổi gì).
   */
  deleteEntry(ownerUserId: number, entryId: number, version: number, at: string): boolean;
}
