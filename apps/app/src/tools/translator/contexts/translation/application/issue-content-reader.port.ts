import type { ProjectScope } from "../../../../../shared/project-scope.ts";

export type ContentKind = "title" | "body" | "comment";

/** Một đoạn nội dung của issue ở dạng Translation cần (ACL: không phải kiểu của Tracking). `text` là bản gốc nguyên văn. */
export interface ReadContent {
  readonly contentId: string;
  readonly kind: ContentKind;
  readonly text: string;
  readonly hash: string; // sha256 hex của text
  readonly createdAt: string | null; // null cho title/body
}

export interface IssueContentView {
  readonly closed: boolean;
  /** Issue đang được theo dõi (006b); `false` thì worker chỉ dịch mục `requested`. */
  readonly listening: boolean;
  /** Title gốc (làm `hint` khi title không nằm trong job); null nếu chưa có. */
  readonly title: string | null;
  /** Chỉ các mục tìm thấy trong số `contentIds` yêu cầu, theo thứ tự title, body, comment (theo `createdAt`, rồi `contentId`). */
  readonly contents: readonly ReadContent[];
}

/** Kết quả `readAll`: như `IssueContentView` kèm project của issue (để tạo job). */
export interface IssueContentSnapshot extends IssueContentView {
  readonly projectId: string;
}

/**
 * Port đọc nội dung issue lúc chạy job (ADR-0012). Đồng bộ. Trả `undefined` nếu issue không còn trong kho của Tracking
 * (worker coi như không còn mục nào).
 */
export interface IssueContentReader {
  read(issueId: string, contentIds: readonly string[]): IssueContentView | undefined;
  /**
   * Mọi nội dung của issue (011, Dịch ngay) cùng thứ tự và hình như `read`. Issue chỉ có mốc (chưa tải nội dung) → `contents: []`;
   * issue không có → `undefined`. Gọi trong `UnitOfWork.run` để nhất quán với bản dịch và job.
   */
  readAll(issueId: string): IssueContentSnapshot | undefined;
  /**
   * (116, ADR-0053) Issue có và thuộc phạm vi project của người gọi (Tracking `isIssueInScope`: `all` luôn đúng; `only` cần đang nằm
   * trên một board đang theo dõi thuộc phạm vi). Issue không có → `false`. Gọi trong `UnitOfWork.run`.
   */
  isInScope(issueId: string, scope: ProjectScope): boolean;
}
