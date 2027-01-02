import type { AssigneeSet } from "../domain/assignee-change.ts";
import type { BoardScan } from "../domain/board-scan.ts";
import type { CloseRule } from "../domain/close-rule.ts";
import type { Content, ContentKind } from "../domain/content.ts";
import type { IssueRelations } from "../domain/issue-relations.ts";
import type { AddedBy, IssueBoard, IssueCard, LabelSet, OnBoardIssue, ProjectIssue, ProjectSource, StoredIssue, TrackedProject } from "../domain/issue.ts";
import type { SavedBacklogFilter } from "../domain/saved-backlog-filter.ts";
import type { ProjectPollRecord } from "../domain/poll-record.ts";
import type { IssueReadState, ReadMark } from "../domain/read-state.ts";
import type { ManualInterest, RelevanceContent } from "../domain/relevance.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";

/**
 * Port của context Tracking: lưu project, issue, content. Đồng bộ vì `node:sqlite` đồng bộ; gọi trong
 * `UnitOfWork.run` khi cần nguyên tử (ADR-0011). Không có `await` giữa các lời gọi trong một transaction.
 */
export interface TrackingRepository {
  /**
   * Tạo hàng project (chưa lấy mốc, `source = config`, `CloseRule` mặc định, `seq` = max + 1) nếu chưa có; trả trạng thái
   * hiện tại. Không đổi hàng đã có (kể cả hàng đã bỏ).
   */
  ensureProject(ref: { id: string; owner: string; ownerType: "org" | "user"; number: number }): TrackedProject;
  getProject(id: string): TrackedProject | undefined;
  /** Project đang theo dõi (`removedAt = null`), theo `seq` tăng dần (013a). */
  listProjects(): TrackedProject[];
  /** Mọi project kể cả đã bỏ, theo `seq` (cho `SyncConfiguredProjects`). */
  listAllProjects(): TrackedProject[];
  /**
   * Thêm project mới (chưa lấy mốc), `seq` = max(seq) + 1 trên cả hàng đã bỏ. (118) `addedBy`: người thêm từ UI, `null` cho hàng cấu hình.
   * (119) `restricted`: cờ "board hạn chế" theo đường ghi (`defaultRestricted`); vắng = `false` (mặc định của cột).
   */
  insertProject(project: {
    id: string;
    owner: string;
    ownerType: "org" | "user";
    number: number;
    statusField: string;
    closedStatuses: readonly string[];
    source: ProjectSource;
    addedBy: AddedBy | null;
    restricted?: boolean;
  }): TrackedProject;
  /** Ghi `CloseRule` (và nguồn) của hàng đã có; không đụng mốc/`removedAt`. */
  updateProjectConfig(id: string, config: { statusField: string; closedStatuses: readonly string[]; source: ProjectSource }): void;
  /**
   * (120b, D-3) Sửa quy tắc đóng của hàng đã có: chỉ ghi `statusField`/`closedStatuses`; không đụng nguồn, mốc, `seq`, "Thêm bởi",
   * `removedAt`, `project_issue`, `issue`. Áp cho issue ở chu kỳ poll kế tiếp (không tính lại ở đây). Gọi trong `UnitOfWork.run`.
   */
  setCloseRule(id: string, rule: CloseRule): void;
  /**
   * Theo dõi lại project đã bỏ: `removedAt = null`, `baselinedAt = null` (lấy mốc lại), ghi `CloseRule`; `seq`, `lastPolledAt` giữ.
   * (118) Có `addedBy` thì ghi đè "Thêm bởi"; vắng thì giữ giá trị đang có (đồng bộ cấu hình không đụng). (119) Có `restricted` thì ghi
   * đè cờ "board hạn chế"; vắng thì giữ (đồng bộ cấu hình không đụng). (018) Không đụng việc quét của board: bên gọi tự cho quét lại board bị bỏ lúc đang tạm dừng (`resumeScan`).
   */
  reactivateProject(id: string, config: { statusField: string; closedStatuses: readonly string[]; source: ProjectSource; addedBy?: AddedBy; restricted?: boolean }): void;
  /** (119, D-1) Ghi cờ "board hạn chế" của hàng đã có; không đụng cột khác. Gọi trong `UnitOfWork.run`. */
  setProjectRestricted(id: string, restricted: boolean): void;
  /** (018) Ghi việc quét của board; không đụng cột khác. Gọi trong `UnitOfWork.run`. */
  saveBoardScan(id: string, scan: BoardScan): void;
  /** (119, D-5) Ghi một lượt tự cấp (bảng `project_self_grant`; project phải tồn tại, FK). `at` ISO UTC từ `Clock`. */
  recordSelfGrant(projectId: string, userId: number, at: string): void;
  /** (119, D-5) Lượt tự cấp của các project đã cho, mỗi project theo `at` tăng dần; project không có lượt nào thì vắng trong map. */
  listSelfGrants(projectIds: readonly string[]): Map<string, ReadonlyArray<{ readonly userId: number; readonly at: string }>>;
  /** (119, D-5) Xoá mọi lượt tự cấp của project (gỡ board, 120a). Không có thì không làm gì. */
  deleteSelfGrantsOf(projectId: string): void;
  /** Bỏ project khỏi theo dõi: `removedAt = at`. Không xoá gì khác. */
  removeProject(id: string, at: string): void;
  /**
   * 120a (D-3): gỡ board: `removedAt = at`, `baselinedAt = null` (thêm lại thì lấy mốc lại), `lastPolledAt = null` và `lastPoll` xoá
   * (thêm lại là board chưa quét), (018) việc quét về mặc định; `seq`, `addedBy`, `title`, `source`, `CloseRule` giữ. Khác `removeProject` (bỏ qua cấu hình, giữ mốc).
   */
  markProjectRemoved(id: string, at: string): void;
  /**
   * 120a (D-3): xoá hẳn các issue đã cho khỏi Tracking: hàng của issue ở `content`, `issue_card`, `issue_read_mark`,
   * `issue_assignee_set`, (135) `issue_label_set`, `issue_interest`, `issue_inbox_pin`, (054a) `issue_sub_issue` (danh sách con của issue), `issue_relation`,
   * mọi `project_issue` (mọi project) rồi `issue` (thứ tự theo FK). Danh sách con của issue khác trỏ tới issue bị xoá thì giữ;
   * chia lô 500 id. Id không tồn tại thì bỏ qua. Gọi trong `UnitOfWork`.
   */
  purgeIssues(issueIds: readonly string[]): void;
  /** 120a (D-3): xoá một hàng `project_issue`; không có thì không làm gì. Không đụng hàng `issue`. */
  deleteProjectIssue(projectId: string, issueId: string): void;
  /** 120a (D-3): xoá mọi lựa chọn project đang xem trỏ tới project (người xem rơi về project mặc định, 048). */
  deleteViewingProjectsOf(projectId: string): void;
  /** Ghi bản ghi poll của project (013a). */
  recordProjectPoll(projectId: string, record: ProjectPollRecord): void;
  markBaselined(projectId: string, at: string): void;
  markPolled(projectId: string, at: string): void;
  /** Ghi tên project (007); `PollCycle` chỉ gọi khi tên khác null và khác giá trị đã lưu. */
  setProjectTitle(projectId: string, title: string): void;
  /** Mọi issue có hàng `project_issue` của project (kể cả `onBoard = false`), theo id. */
  listIssues(projectId: string): StoredIssue[];
  getIssue(id: string): StoredIssue | undefined;
  /** Đọc theo lô (013a): issue đã lưu trong ids (toàn app, không phụ thuộc project); id không có thì vắng trong map. */
  getIssues(ids: readonly string[]): Map<string, StoredIssue>;
  /** Mọi hàng `project_issue` của các issue đã cho (mọi project), kèm trạng thái project; sắp theo `seq` của project rồi id issue. */
  listBoardsOf(issueIds: readonly string[]): IssueBoard[];
  /**
   * Chèn hoặc ghi đè hàng `project_issue`; issue và project phải tồn tại. (054a) `status` vắng: chèn `NULL`, hàng đã có giữ Status
   * đang lưu; có (kể cả `null`) thì ghi.
   */
  saveProjectIssue(row: ProjectIssue): void;
  /**
   * 054a (ADR-0058): quan hệ cha/con đã lưu của các issue đã cho; issue chưa quan sát (vắng hàng `issue_relation`) thì vắng trong map.
   * Danh sách con theo `position`. Chia lô 500 id mỗi câu truy vấn.
   */
  getRelations(issueIds: readonly string[]): Map<string, IssueRelations>;
  /**
   * 054a: thay toàn bộ quan hệ của issue (hàng `issue_relation` + danh sách `issue_sub_issue`); issue phải tồn tại (FK). Không đụng
   * bảng khác, không phát event. Gọi trong `UnitOfWork.run` (nhiều câu ghi).
   */
  saveRelations(issueId: string, relations: IssueRelations): void;
  /** Sau quét thành công: `onBoard = true` cho hàng của project có trong `presentIssueIds`, `false` cho hàng còn lại. Không tạo hàng. */
  setOnBoard(projectId: string, presentIssueIds: readonly string[]): void;
  /** Chỉ đọc theo lô (023): thẻ của các issue đã cho; issue không có thẻ thì vắng trong map. */
  listIssueCards(issueIds: readonly string[]): Map<string, IssueCard>;
  /** Chèn hoặc ghi đè thẻ (theo `issueId`, issue phải tồn tại). Không đụng hàng `issue`. */
  saveIssueCard(card: IssueCard): void;
  /** Chỉ đọc (023): hàng `project_issue` có `onBoard = true` của project đang theo dõi (`removedAt = null`), theo issue id; project không theo dõi → rỗng. */
  listOnBoard(projectId: string): OnBoardIssue[];
  /**
   * Ghi `issue.closed` (đóng hiệu lực) kèm "Đóng từ lúc" (229): đóng → giữ mốc đang có, chưa có thì `at`; mở → xoá mốc. `at` ISO UTC từ
   * `Clock`. Không đụng cột khác.
   */
  setIssueClosed(issueId: string, closed: boolean, at: string): void;
  /** 229: đặt "Đóng từ lúc" = `at` cho mọi issue đang đóng hiệu lực mà chưa có mốc. Trả số issue đã đặt. Idempotent. */
  startClosedSince(at: string): number;
  /**
   * Chỉ đọc (010): mọi issue đã tải nội dung (`contentsLoaded`) của mọi project, theo id (read model tự sắp).
   * Có `onBoardOfProject` thì chỉ issue có `project_issue` của project đó với `onBoard = true`, project đang theo dõi (`removedAt = null`).
   */
  listLoadedIssues(filter?: { onBoardOfProject?: string }): StoredIssue[];
  /** Đặt `listening` (006b): `false` = không theo dõi, `null` = theo dõi (mặc định). Issue không tồn tại thì không làm gì. */
  setListening(issueId: string, listening: boolean | null): void;
  /**
   * Chèn hoặc ghi đè các trường của issue, trừ project gốc (`projectId` chỉ ghi lần chèn đầu), read state và `listening` (có hàm riêng).
   * (230) Không đụng `contentsCleanedAt`, `contentsFetchedAt`. (229) `closed = false` thì xoá "Đóng từ lúc"; `closed = true` thì giữ nguyên mốc: bên gọi làm issue thành đóng phải gọi thêm `setIssueClosed`.
   */
  saveIssue(issue: StoredIssue): void;
  listContents(issueId: string): Array<Content & { issueId: string }>;
  /** Chỉ đọc (230): mọi issue đang đóng hiệu lực, có "Đóng từ lúc", đã tải nội dung và nội dung đang còn (`hasCleanedContents` là sai). */
  listClosedWithContents(): StoredIssue[];
  /** 230: xoá mọi content trừ title của các issue đã cho và ghi `contentsCleanedAt = at`. Không đụng bảng khác. Gọi trong `UnitOfWork.run`. */
  cleanContents(issueIds: readonly string[], at: string): void;
  /** 230: issue đã mở lại và nội dung đã lấy lại: bỏ `contentsCleanedAt`. */
  restoreContents(issueId: string): void;
  /** 230: ghi `contentsFetchedAt`; không đụng cột khác. */
  setContentsFetched(issueId: string, at: string): void;
  /** Chỉ đọc (230): số issue đang ở trạng thái đã dọn nội dung. */
  countCleaned(): number;
  /** Chỉ đọc theo lô (230): cỡ chữ (byte) mà `cleanContents` sẽ xoá, theo issue. Issue không có gì để xoá thì vắng. */
  cleanableBytesOf(issueIds: readonly string[]): Map<string, number>;
  /** Chỉ đọc theo lô (230): issue có ít nhất một người đang Ghim ở Inbox, bất kể ai. */
  pinnedIssues(issueIds: readonly string[]): Set<string>;
  /** Chỉ đọc theo lô (230): issue có ít nhất một người đã bấm "Đánh dấu chưa đọc" mà chưa mở lại. */
  markedUnreadIssues(issueIds: readonly string[]): Set<string>;
  /** Chỉ đọc theo lô (230): bản ghi Quan tâm tay của mọi người xem, theo issue. Issue không ai bấm thì vắng. */
  listManualInterests(issueIds: readonly string[]): Map<string, Map<ViewerId, ManualInterest>>;
  /** Chỉ đọc theo lô (230): `Issue.lastTranslatedAt` của các issue có giá trị. */
  listLastTranslatedAt(issueIds: readonly string[]): Map<string, string>;
  /** Chỉ đọc theo lô (228): cỡ chữ (byte) của mọi content của các issue đã cho, không nạp chữ. Chia lô 500 id mỗi câu truy vấn. */
  contentBytesOf(issueIds: readonly string[]): number;
  /** Chỉ đọc theo lô (008): content kind `title` của các issue đã cho (issue không có title thì bỏ qua); chia lô 500 id mỗi câu truy vấn. */
  listTitles(issueIds: readonly string[]): Array<Content & { issueId: string }>;
  /** Chèn hoặc cập nhật (theo `Content.id`), kèm chỉ mục mention `Content.mentions` (105); không xoá content nào. */
  upsertContents(issueId: string, contents: readonly Content[]): void;
  /**
   * 105 (D-1): tập assignee quan sát ở lần quét của các issue đã cho; issue chưa quan sát (vắng hàng) thì vắng trong map.
   * Chia lô 500 id mỗi câu truy vấn.
   */
  getAssigneeSets(issueIds: readonly string[]): Map<string, AssigneeSet>;
  /** 105: chèn hoặc ghi đè tập assignee quan sát của issue (issue phải tồn tại, FK); `observedAt` ISO UTC từ `Clock`. Không đụng bảng `issue`. */
  saveAssigneeSet(issueId: string, set: AssigneeSet, observedAt: string): void;
  /**
   * 105 (D-5): chỉ đọc theo lô, siêu dữ liệu content cho hàm liên quan (`kind`, `author`, `mentions`, `ghCreatedAt`, `ghUpdatedAt`;
   * **không** đọc `text`). Issue không có content thì vắng trong map. Content chưa lập chỉ mục mention (`NULL`) coi như không mention.
   */
  listRelevanceContents(issueIds: readonly string[]): Map<string, RelevanceContent[]>;
  /**
   * 106 (D-1): chỉ đọc theo lô, bản ghi Quan tâm tay của người xem với các issue đã cho; chưa từng bấm thì vắng trong map.
   * Chia lô 500 id mỗi câu truy vấn.
   */
  getManualInterests(viewer: ViewerId, issueIds: readonly string[]): Map<string, ManualInterest>;
  /** 106: chèn hoặc ghi đè bản ghi Quan tâm tay của người xem với issue (issue phải tồn tại, FK). Không đụng dấu đọc hay `listening`. */
  saveManualInterest(viewer: ViewerId, issueId: string, interest: ManualInterest): void;
  /**
   * 111 (D-1): chỉ đọc theo lô, ghim ở Inbox của người xem với các issue đã cho: `issueId → pinnedAt`; không ghim thì vắng trong map.
   * Chia lô 500 id mỗi câu truy vấn.
   */
  getInboxPins(viewer: ViewerId, issueIds: readonly string[]): Map<string, string>;
  /**
   * 111: ghim issue cho người xem (issue phải tồn tại, FK). Trả `true` khi tạo ghim mới; đã ghim thì giữ `pinnedAt` cũ và trả `false`.
   * Không đụng bản ghi Quan tâm, dấu đọc hay `listening` (use case quyết định ghi Quan tâm).
   */
  saveInboxPin(viewer: ViewerId, issueId: string, pinnedAt: string): boolean;
  /** 111: bỏ ghim; không có ghim thì không làm gì (idempotent). */
  deleteInboxPin(viewer: ViewerId, issueId: string): void;
  /** 105 (D-4): tối đa `limit` content chưa lập chỉ mục mention (`mentions IS NULL`), theo rowid. */
  listContentsWithoutMentions(limit: number): Array<{ readonly id: string; readonly kind: ContentKind; readonly text: string }>;
  /** 105: ghi chỉ mục mention của một content; không đụng cột khác. Content không tồn tại thì không làm gì. */
  setContentMentions(contentId: string, mentions: readonly string[]): void;
  /** `MAX(Issue.ghUpdatedAt)` của các issue có hàng `project_issue` của project (so bằng thời điểm), null nếu chưa có issue. Cho 009 / 018. */
  lastSeen(projectId: string): string | null;
  /** 103: `Issue.lastTranslatedAt` (sự thật chung, 006b); `undefined` khi issue không tồn tại. */
  getLastTranslatedAt(issueId: string): string | null | undefined;
  /** 103: ghi `Issue.lastTranslatedAt`; không đụng cột khác, không ghi gì theo người xem. Issue không tồn tại thì không làm gì. */
  setLastTranslatedAt(issueId: string, at: string): void;
  /** 103: mốc đọc của người xem; `null` khi không có hàng (hoặc hàng có mốc `null`). */
  getReadStart(viewer: ViewerId): string | null;
  /** 103: ghi mốc đọc khi người xem chưa có hàng; trả `true` nếu đã ghi. Idempotent; gọi trong transaction của bên phát `AccountCreated`. */
  startReadIfAbsent(viewer: ViewerId, startedAt: string): boolean;
  /** 103: dấu đọc của người xem với issue (105: gồm `assignedAt`); vắng hàng → `NO_READ_MARK`. */
  getReadMark(viewer: ViewerId, issueId: string): ReadMark;
  /** 103: chèn hoặc ghi đè dấu đọc của người xem; issue phải tồn tại (FK), không thì ném. Không đụng dấu của người khác. */
  saveReadMark(viewer: ViewerId, issueId: string, mark: ReadMark): void;
  /** Read state của người xem với issue (103: `readStateFor` từ `lastTranslatedAt`, dấu đọc, mốc đọc); `undefined` khi issue không tồn tại. */
  getReadState(viewer: ViewerId, issueId: string): IssueReadState | undefined;
  /** Chỉ đọc theo lô: read state của người xem với các issue đã cho (issue không tồn tại thì bỏ qua). */
  listReadStates(viewer: ViewerId, issueIds: readonly string[]): Map<string, IssueReadState>;
  /**
   * Chỉ đọc (103): mọi issue chưa đọc với người xem, `unreadAt` giảm dần (so bằng thời điểm), rồi `id`. Không lọc phạm vi project:
   * bên gọi lọc bằng `isIssueInScope`. 105: ứng viên gồm cả issue có dấu "vừa được assign" (`assignedAt`).
   */
  listUnread(viewer: ViewerId): Array<{ issue: StoredIssue; readState: IssueReadState }>;
  /** Chỉ đọc (048, 103): số issue chưa đọc với người xem theo project, chỉ tính issue đang nằm trên board (`project_issue.on_board = 1`); issue trên hai board được đếm ở cả hai. Project không có issue chưa đọc thì không có khoá. */
  countUnreadByProject(viewer: ViewerId): Map<string, number>;
  /** Chỉ đọc (048): id project đang xem đã lưu của người xem; `null` khi chưa chọn. Không kiểm project còn theo dõi (đó là việc của `resolveViewingProject`). */
  getViewingProject(viewer: ViewerId): string | null;
  /** Upsert lựa chọn của người xem (một hàng mỗi người xem); `projectId` phải có trong `tracked_project` (FK), không thì ném. `selectedAt` là ISO UTC từ `Clock`. */
  saveViewingProject(viewer: ViewerId, projectId: string, selectedAt: string): void;
  /** 029: đổi chủ hàng lựa chọn từ `from` sang `to` (giữ `project_id`, `selected_at`) khi `from` có hàng và `to` chưa có. Trả `true` nếu đã đổi. Gọi trong transaction của bên phát event. */
  adoptViewingProject(from: ViewerId, to: ViewerId): boolean;
  /** Chỉ đọc (134): tập Status "có thể nhận" của người xem cho project, theo thứ tự đã lưu; chưa chọn → `[]`. */
  getClaimableStatuses(viewer: ViewerId, projectId: string): string[];
  /** 134: ghi đè tập Status "có thể nhận" (đã chuẩn hoá) của người xem cho project; rỗng → xoá hàng. `projectId` phải có (FK). `at` ISO UTC từ `Clock`. */
  saveClaimableStatuses(viewer: ViewerId, projectId: string, statuses: readonly string[], at: string): void;
  /**
   * 135: tập label quan sát ở lần quét của các issue đã cho; issue chưa quan sát (vắng hàng `issue_label_set`) thì vắng trong map.
   * Chia lô 500 id mỗi câu truy vấn.
   */
  getLabelSets(issueIds: readonly string[]): Map<string, LabelSet>;
  /** 135: chèn hoặc ghi đè tập label quan sát của issue (issue phải tồn tại, FK); `observedAt` ISO UTC từ `Clock`. Không đụng bảng khác. */
  saveLabelSet(issueId: string, set: LabelSet, observedAt: string): void;
  /** Chỉ đọc (135): bộ lọc Backlog đã lưu của người xem cho project; chưa lưu → `null`. */
  getBacklogFilter(viewer: ViewerId, projectId: string): SavedBacklogFilter | null;
  /** 135: ghi đè bộ lọc đã lưu (đã chuẩn hoá) của người xem cho project; `null` → xoá hàng. `projectId` phải có (FK). `at` ISO UTC từ `Clock`. */
  saveBacklogFilter(viewer: ViewerId, projectId: string, filter: SavedBacklogFilter | null, at: string): void;
}
