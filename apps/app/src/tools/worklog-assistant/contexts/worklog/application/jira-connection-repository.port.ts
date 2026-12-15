import type { SealedSecret } from "../../../../../shared/ports/secret-cipher.port.ts";
import type { JiraFlavor } from "../../../shared/ports/jira-gateway.port.ts";
import type { PatRejection } from "../domain/jira-connection.ts";

/** Liên kết định danh Jira đã lưu (089 D-1, D-3). `jiraKey`, `jiraName` chỉ ở phía server. */
export interface StoredJiraLink {
  readonly userId: number;
  readonly jiraKey: string;
  readonly jiraName: string;
  readonly displayName: string | null;
  readonly linkedAt: string;
  readonly refreshedAt: string;
  /**
   * (102 D-6) Loại Jira của `jiraKey` (Server `key`, Cloud `accountId`). Vắng = `server`: repository chỉ trả trường này khi `cloud` (hàng
   * có từ 089 và mọi hàng Server đọc như trước), ghi `server` khi vắng.
   */
  readonly flavor?: JiraFlavor;
}

/** PAT (102: thông tin đăng nhập Jira của cả hai loại) đã lưu (089 D-3): chỉ dạng niêm phong + dạng che; gắn địa chỉ Jira lúc lưu. */
export interface StoredJiraPat {
  readonly userId: number;
  readonly sealedToken: SealedSecret;
  readonly tokenHint: string;
  readonly jiraBaseUrl: string;
  readonly rejectedReason: PatRejection | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  /**
   * (102 D-5) Loại Jira của thông tin đăng nhập: `server` = PAT niêm phong `jira/pat`; `cloud` = gói `{ email, apiToken }` niêm phong
   * `jira/cloud`. Vắng = `server` (như `StoredJiraLink.flavor`).
   */
  readonly flavor?: JiraFlavor;
}

/**
 * Lưu trữ Kết nối Jira của Worklog (089 D-3). Đồng bộ (SQLite). Không bao giờ nhận hay trả bản rõ của PAT. Ghi liên kết + PAT cùng
 * nhau thì người gọi bọc trong một `UnitOfWork.run` (đọc lại liên kết trong transaction trước khi ghi).
 */
export interface JiraConnectionRepository {
  /** `null` khi người này chưa liên kết. */
  linkOf(userId: number): StoredJiraLink | null;
  /** userId đang giữ `jiraKey`, hoặc `null`. */
  linkOwnerOf(jiraKey: string): number | null;
  /** Mọi liên kết, theo `linkedAt` rồi `userId` tăng dần. */
  listLinks(): StoredJiraLink[];
  /** Tạo liên kết; `false` (không ghi, không ném) khi người này đã có liên kết hoặc `jiraKey` đã thuộc người khác. */
  insertLink(link: StoredJiraLink): boolean;
  /** Làm mới `jiraName`, `displayName`, `refreshedAt` của liên kết đang có (không có → không làm gì). */
  refreshLink(userId: number, jiraName: string, displayName: string | null, at: string): void;
  /**
   * (102 D-6) Thay liên kết đang có của người này bằng định danh của loại Jira khác (`relink`): đổi `jiraKey`, `jiraName`, `displayName`,
   * `flavor`, `refreshedAt`, **giữ `linkedAt`**. `false` (không ghi, không ném) khi người này chưa có liên kết hoặc `jiraKey` đã thuộc người
   * khác.
   */
  relink(userId: number, link: { readonly jiraKey: string; readonly jiraName: string; readonly displayName: string | null; readonly flavor: JiraFlavor }, at: string): boolean;
  /** Idempotent: `true` nếu có hàng bị xoá. */
  deleteLink(userId: number): boolean;
  /** `null` khi người này không có PAT. */
  patOf(userId: number): StoredJiraPat | null;
  /** Upsert theo `userId`; giữ `createdAt` của hàng đã có. */
  savePat(pat: StoredJiraPat): void;
  /**
   * Đánh dấu PAT `reason` chỉ khi PAT hiện tại vẫn là `sealedToken` (chưa bị thay) và chưa bị đánh dấu. `true` nếu đổi trạng thái
   * (người gọi ghi log một lần khi chuyển). Không đổi `updatedAt` (thời điểm lưu PAT).
   */
  markPatRejected(userId: number, reason: PatRejection, sealedToken: SealedSecret): boolean;
  /** Idempotent: `true` nếu có hàng bị xoá. */
  deletePat(userId: number): boolean;
}
