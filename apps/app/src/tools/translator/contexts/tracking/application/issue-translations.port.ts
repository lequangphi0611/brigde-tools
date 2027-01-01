/**
 * Port (230): phần của Translation mà việc dọn nội dung cần biết. Khai ở Tracking, lắp ở composition root trên kho job dịch (cùng DB, đồng bộ). Chỉ đọc.
 */
export interface IssueTranslations {
  /** Trong các issue đã cho: issue còn bản dịch đang chờ, đang giữ, đang chạy, hoặc hỏng sau `since`. */
  busyIssues(issueIds: readonly string[], since: string): ReadonlySet<string>;
  /** Cỡ chữ (byte) bản dịch của từng issue, không tính các content đã cho. Issue không có bản dịch thì vắng. */
  bytesOf(issueIds: readonly string[], exceptContentIds: readonly string[]): ReadonlyMap<string, number>;
}
