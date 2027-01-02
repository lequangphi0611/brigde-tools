/**
 * Port: đọc dữ liệu GitHub Projects v2 (ADR-0010). Adapter thật gọi `gh api graphql` qua child process;
 * adapter fake đọc từ fixture do test nạp qua test-harness.
 *
 * Hai pha: `scanProject` thấy mọi Issue trên board (chỉ nodeId + mốc), `fetchIssueDetails` lấy nội dung
 * cho những issue đã đổi; `fetchIssueByNumber` (011, ADR-0018) lấy một issue theo `owner/repo` + số (không cần nằm trên board). Adapter chỉ trả dữ liệu, không áp quy tắc "issue đã đóng" (domain Tracking, 005b).
 */
export interface ProjectRef {
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
}

/** Giá trị field single select của item trên board. */
export interface ProjectItemStatus {
  readonly name: string;
  readonly optionId: string;
}

export interface ProjectIssueStamp {
  readonly nodeId: string;
  readonly updatedAt: string; // ISO — luôn là Issue.updatedAt, không phải item.updatedAt
  readonly state: "OPEN" | "CLOSED"; // Issue.state
  /** Thông tin thẻ issue (023, ADR-0022): để liệt kê backlog, kể cả issue chưa tải nội dung. */
  readonly repo: string; // owner/name
  readonly number: number;
  readonly url: string;
  readonly title: string;
  /** null: không yêu cầu field, field không có, item chưa có giá trị, hoặc field không phải single select. */
  readonly status: ProjectItemStatus | null;
  /**
   * 105 (ADR-0050): assignees của Issue lấy ở lần quét; `null` khi không yêu cầu (`ScanOptions.assignees = false`).
   * `logins` như GitHub trả (tối đa 20), `total` = `assignees.totalCount` (lớn hơn số login khi bị cắt).
   */
  readonly assignees: ScanAssignees | null;
  /** 054a (ADR-0058): quan hệ cha/con Sub-issues gốc của Issue ở lần quét; `null` khi không yêu cầu (`ScanOptions.relations = false`). */
  readonly relations: ScanRelations | null;
  /** 135 (ADR-0022 "Bổ sung (135)"): label của Issue ở lần quét; vắng khi không yêu cầu (`ScanOptions.labels` vắng hoặc `false`). */
  readonly labels?: ScanLabels;
}

/** 135a/135: label của một Issue ở lần quét: `names` tối đa 20 như GitHub trả (thứ tự GitHub), `total` = `labels.totalCount`. */
export interface ScanLabels {
  readonly names: readonly string[];
  readonly total: number;
}

/**
 * 054a: một issue liên quan (cha hoặc con) như GitHub trả ở lần quét. Có thể ngoài board, khác repo; `state` là `Issue.state`
 * (không áp quy tắc đóng).
 */
export interface RelatedIssueRef {
  readonly nodeId: string;
  readonly repo: string; // owner/name
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly state: "OPEN" | "CLOSED";
}

/**
 * 054a: quan hệ Sub-issues gốc của một Issue. `parent` null = không có cha hoặc cha không đọc được (GraphQL không phân biệt).
 * `subIssues.nodes` theo **thứ tự GitHub trả**, đủ (adapter đã phân trang); `null` = node con không đọc được.
 * `subIssues.total` = `subIssues.totalCount`; không hứa `nodes.length === total` (con thêm/bớt giữa hai trang).
 */
export interface ScanRelations {
  readonly parent: RelatedIssueRef | null;
  readonly subIssues: { readonly total: number; readonly nodes: readonly (RelatedIssueRef | null)[] };
}

/** 105: tập assignee của một Issue ở lần quét. */
export interface ScanAssignees {
  readonly logins: readonly string[];
  readonly total: number;
}

export interface ScanOptions {
  /** Tên field Status của project; null = không đọc. */
  readonly statusField: string | null;
  /** 105: đọc assignees ở lần quét (poller luôn `true`); `false` giữ đúng query quét trước 110. */
  readonly assignees: boolean;
  /** 054a: đọc quan hệ cha/con (poller `true`); `false` giữ đúng query quét như trước 054a, từng byte. */
  readonly relations: boolean;
  /** 135: đọc label (`labels(first: 20)`, poller `true`); vắng hoặc `false` giữ đúng query quét như trước 135, từng byte. */
  readonly labels?: boolean;
}

export interface ProjectScan {
  /** `ProjectV2.title` (tên project, 007 Câu 5b). null: thiếu hoặc không phải chuỗi; không làm scan lỗi. */
  readonly title: string | null;
  readonly issues: readonly ProjectIssueStamp[]; // mọi Issue trên board, mỗi nodeId một lần
  readonly skipped: { readonly pullRequest: number; readonly draftIssue: number; readonly inaccessible: number };
  readonly statusField: "found" | "missing" | "not_single_select" | "not_requested";
  readonly pages: number;
  /** 054a: số lần gọi thêm để phân trang danh sách con (> 50 con); 0 khi `relations: false`. */
  readonly subIssuePages: number;
}

export interface ProjectFieldOption {
  readonly name: string;
}

/** Field single select của board (013b); `options` theo thứ tự của GitHub. */
export interface ProjectSingleSelectField {
  readonly name: string;
  readonly options: readonly ProjectFieldOption[];
}

/** Mô tả project cho wizard thêm project (013b, ADR-0023): đủ để người dùng nhận ra board và chọn `CloseRule`. */
export interface ProjectDescription {
  /** `ProjectV2.title`; không phải chuỗi → null (như `ProjectScan.title`). */
  readonly title: string | null;
  /** Chỉ field single select, thứ tự như GitHub. */
  readonly singleSelectFields: readonly ProjectSingleSelectField[];
  /** `items.totalCount` (mọi loại item). */
  readonly itemCount: number;
  /** Mẫu từ ≤ 100 item đầu (một lần gọi, không phân trang). */
  readonly sample: {
    readonly items: number;
    /** Issue trong mẫu theo repo, số issue giảm dần rồi tên tăng dần. */
    readonly repos: readonly { readonly repo: string; readonly issues: number }[];
    /** Item `content` null hoặc kiểu lạ trong mẫu (PR, draft không tính). */
    readonly inaccessible: number;
  };
}

export interface GitHubCommentSnapshot {
  readonly nodeId: string;
  readonly author: string | null; // null: tài khoản đã xoá
  readonly body: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GitHubIssueSnapshot {
  readonly nodeId: string;
  readonly repo: string; // owner/name
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly body: string;
  readonly assignees: readonly string[];
  readonly updatedAt: string; // ISO — luôn là Issue.updatedAt, không phải item.updatedAt
  readonly comments: readonly GitHubCommentSnapshot[]; // đủ mọi comment, createdAt tăng dần
}

export interface IssueDetails {
  readonly issues: readonly GitHubIssueSnapshot[];
  /** nodeId không còn đọc được. */
  readonly missing: readonly string[];
}

/** 230: trạng thái của một issue, không kèm nội dung. */
export interface IssueState {
  readonly nodeId: string;
  readonly state: "OPEN" | "CLOSED"; // Issue.state
  readonly updatedAt: string; // Issue.updatedAt
}

export interface IssueStates {
  readonly issues: readonly IssueState[];
  /** nodeId không còn đọc được. */
  readonly missing: readonly string[];
}

export type GitHubFailureReason =
  | "gh_not_found"
  | "not_authenticated"
  | "scope_missing"
  | "project_not_found"
  | "projects_v2_unsupported"
  | "network"
  | "timeout"
  | "process_failed"
  | "bad_output";

/** Lỗi của adapter GitHub. Message và detail không chứa owner, hostname, id hay nội dung. */
export class GitHubFailure extends Error {
  constructor(
    readonly reason: GitHubFailureReason,
    readonly detail?: string,
  ) {
    super(reason);
    this.name = "GitHubFailure";
  }
}

export interface GitHubGateway {
  scanProject(project: ProjectRef, options: ScanOptions): Promise<ProjectScan>;
  fetchIssueDetails(nodeIds: readonly string[]): Promise<IssueDetails>;
  /** 230: như `fetchIssueDetails` nhưng chỉ lấy trạng thái đóng hay mở và lúc cập nhật, 100 issue một lần gọi. Token hỏng thì ném, không coi là `missing`. */
  fetchIssueStates(nodeIds: readonly string[]): Promise<IssueStates>;
  /**
   * Lấy một issue theo `owner/name` + số, cùng trường như `fetchIssueDetails` (kể cả issue đã đóng, issue không trên board).
   * `null` = không đọc được: repo hoặc issue không tồn tại, không có quyền, hoặc số là pull request (không phải lỗi).
   * Lỗi hệ thống (xác thực, mạng, timeout…) ném `GitHubFailure`.
   */
  fetchIssueByNumber(ref: IssueRef): Promise<GitHubIssueSnapshot | null>;
  /**
   * Kiểm truy cập (009, ADR-0019): `gh` có trong PATH, đã đăng nhập vào `GH_HOST`, mạng ổn, token có scope `read:project`,
   * máy chủ có Projects v2. Trả login của tài khoản đang dùng. Không ghi DB, không phát event, không cần project.
   * Lỗi (kể cả thiếu scope) ném `GitHubFailure`; không có kết quả "null".
   */
  checkAccess(): Promise<{ readonly login: string }>;
  /**
   * Mô tả project cho wizard (013b): tên, field single select + option, số item, mẫu repo từ ≤ 100 item đầu. Một lần gọi
   * `gh`, chỉ chạy khi người dùng bấm "Kiểm tra". Không ghi DB. Project không tồn tại hoặc không có quyền →
   * `GitHubFailure("project_not_found")` (ưu tiên `scope_missing`/`not_authenticated`); sai hình → `bad_output`. Không có kết quả `null`.
   */
  describeProject(project: ProjectRef): Promise<ProjectDescription>;
  /**
   * Tra một người dùng GitHub theo login (104, ADR-0049 quyết định 5). Trả login như GitHub trả về (hoa thường của GitHub);
   * `null` = không có người dùng đó (gồm `user` null không kèm lỗi). Lỗi hệ thống ném `GitHubFailure`. Không ghi DB, không phát event.
   */
  findUser(login: string): Promise<{ readonly login: string } | null>;
}

export interface IssueRef {
  readonly repo: string; // owner/name
  readonly number: number;
}
