import type { Content } from "../domain/content.ts";
import type { StoredIssue, TrackedProject } from "../domain/issue.ts";
import type { IssueReadState } from "../domain/read-state.ts";

/**
 * Port của context Tracking: lưu project, issue, content. Đồng bộ vì `node:sqlite` đồng bộ; gọi trong
 * `UnitOfWork.run` khi cần nguyên tử (ADR-0011). Không có `await` giữa các lời gọi trong một transaction.
 */
export interface TrackingRepository {
  /** Tạo hàng project (chưa lấy mốc) nếu chưa có; trả trạng thái hiện tại. */
  ensureProject(ref: { id: string; owner: string; ownerType: "org" | "user"; number: number }): TrackedProject;
  getProject(id: string): TrackedProject | undefined;
  markBaselined(projectId: string, at: string): void;
  markPolled(projectId: string, at: string): void;
  /** Ghi tên project (007); `PollCycle` chỉ gọi khi tên khác null và khác giá trị đã lưu. */
  setProjectTitle(projectId: string, title: string): void;
  /** Mọi issue của project, theo id. */
  listIssues(projectId: string): StoredIssue[];
  getIssue(id: string): StoredIssue | undefined;
  /** Chỉ đọc (008): issue đã tải nội dung (`contentsLoaded`) của MỌI project, `ghUpdatedAt` giảm dần (so bằng thời điểm), rồi `id`; tối đa `limit`. */
  listRecentIssues(limit: number): StoredIssue[];
  /** Đặt `listening` (006b): `false` = không theo dõi, `null` = theo dõi (mặc định). Issue không tồn tại thì không làm gì. */
  setListening(issueId: string, listening: boolean | null): void;
  /** Chèn hoặc ghi đè các trường của issue, trừ read state và `listening` (có hàm riêng). */
  saveIssue(issue: StoredIssue): void;
  listContents(issueId: string): Array<Content & { issueId: string }>;
  /** Chỉ đọc theo lô (008): content kind `title` của các issue đã cho (issue không có title thì bỏ qua), một câu truy vấn. */
  listTitles(issueIds: readonly string[]): Array<Content & { issueId: string }>;
  /** Chèn hoặc cập nhật (theo `Content.id`); không xoá content nào. */
  upsertContents(issueId: string, contents: readonly Content[]): void;
  /** `MAX(Issue.ghUpdatedAt)` của project (so bằng thời điểm), null nếu chưa có issue. Cho 009 / 018. */
  lastSeen(projectId: string): string | null;
  /** Read state của issue (006b); `undefined` khi issue không tồn tại. Issue có sẵn trước migration 0008 là đã đọc. */
  getReadState(issueId: string): IssueReadState | undefined;
  /** Chỉ đọc theo lô: read state của các issue đã cho (issue không tồn tại thì bỏ qua), một câu truy vấn. */
  listReadStates(issueIds: readonly string[]): Map<string, IssueReadState>;
  /** Ghi read state; không đụng cột khác. Issue không tồn tại thì không làm gì. `saveIssue` không bao giờ ghi đè read state. */
  updateReadState(issueId: string, state: IssueReadState): void;
  /** Chỉ đọc: issue chưa đọc, `coalesce(lastTranslatedAt, unreadSince)` giảm dần (so bằng thời điểm), rồi `id`; tối đa `limit`. */
  listUnread(limit: number): Array<{ issue: StoredIssue; readState: IssueReadState }>;
  /** Chỉ đọc: số issue chưa đọc. */
  countUnread(): number;
  /** Đánh dấu đã đọc mọi issue chưa đọc mà `markRead(state, upTo)` cho phép (bản dịch mới hơn `upTo` thì giữ). Trả số issue đã đổi. */
  markAllRead(upTo: string): number;
}
