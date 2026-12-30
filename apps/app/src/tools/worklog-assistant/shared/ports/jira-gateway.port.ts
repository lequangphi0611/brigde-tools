/**
 * Cổng Jira (088, ADR-0044; 102, ADR-0047: thêm biến thể Jira Cloud chọn theo `JiraAuth`): ACL dùng chung trong tool `worklog-assistant`.
 * File này giữ kiểu giá trị của cổng; mỗi story thêm phương thức thì thêm cùng ca fake + ca contract (`testing/jira-gateway.contract.ts`).
 * Đường dẫn REST trong JSDoc dưới đây là của biến thể Server/DC; biến thể Cloud: ADR-0047.
 */

/** Địa chỉ Jira đã qua `parseJiraBaseUrl` (Worklog domain): tuyệt đối http/https, không user:pass/query/fragment/`/rest/`, không `/` cuối. */
export type JiraBaseUrl = string & { readonly __brand: "JiraBaseUrl" };

/** Lý do không có HTTP response từ Jira (088 D-4). */
export const JIRA_UNREACHABLE_REASONS = ["timeout", "dns", "refused", "tls", "network"] as const;
export type JiraUnreachableReason = (typeof JIRA_UNREACHABLE_REASONS)[number];

/**
 * Kết quả `GET <baseUrl>/rest/api/2/serverInfo` không xác thực (088 D-4). Không mang URL, host, thân response hay `message` lỗi.
 * - `ok`: 2xx, JSON có `version` đúng dạng; `deploymentType` chỉ giữ nếu là chuỗi ngắn, còn lại `null`.
 * - `auth_required`: 401/403 (dự kiến khi admin Jira chặn người ẩn danh). `redirect`: 3xx (không đi theo).
 * - `http`: mã 4xx/5xx khác. `not_jira`: 2xx nhưng không đúng dạng Jira. `unreachable`: không có HTTP response.
 */
export type JiraServerProbe =
  | { readonly kind: "ok"; readonly version: string; readonly versionNumbers: readonly number[]; readonly deploymentType: string | null }
  | { readonly kind: "auth_required"; readonly status: 401 | 403 }
  | { readonly kind: "redirect"; readonly status: number }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** Jira Personal Access Token đã qua `parseJiraPat` (089 D-1, Worklog domain): 8–512 ký tự ASCII nhìn thấy (0x21–0x7E). Bí mật: không log, không trả trình duyệt. */
export type JiraPat = string & { readonly __brand: "JiraPat" };

// ---- 102: Jira Cloud (D-1, D-4, ADR-0047) ----

/** Loại Jira (102 D-2): cài đặt của app `worklog.jiraFlavor`; vắng/hỏng ⇒ `server`. Khái niệm nghiệp vụ, không mang phiên bản REST. */
export const JIRA_FLAVORS = ["server", "cloud"] as const;
export type JiraFlavor = (typeof JIRA_FLAVORS)[number];

/** Email tài khoản Atlassian đã qua `parseJiraEmail` (102 D-4, Worklog domain). Dữ liệu cá nhân: không log, không trả trình duyệt sau khi lưu. */
export type JiraEmail = string & { readonly __brand: "JiraEmail" };

/** API token Jira Cloud đã qua `parseJiraApiToken` (102 D-4): cùng luật `parseJiraPat`. Bí mật: không log, không trả trình duyệt. */
export type JiraApiToken = string & { readonly __brand: "JiraApiToken" };

/** Thông tin đăng nhập Jira Cloud (102 D-4): email tài khoản Atlassian + API token. Chỉ sống trong bộ nhớ một lời gọi. */
export interface JiraCloudAuth {
  readonly flavor: "cloud";
  readonly email: JiraEmail;
  readonly apiToken: JiraApiToken;
}

/**
 * Xác thực của một lời gọi cổng (102 D-4): chuỗi (`JiraPat`) = Jira Server/DC như 089; `JiraCloudAuth` = Jira Cloud. Domain và use case chỉ
 * chuyển nguyên giá trị này; adapter chọn biến thể (đường dẫn, header, bộ đọc) **duy nhất** theo nó.
 */
export type JiraAuth = JiraPat | JiraCloudAuth;

/** Loại Jira của một giá trị xác thực (102 D-1). Thuần. */
export function flavorOfAuth(auth: JiraAuth): JiraFlavor {
  return typeof auth === "string" ? "server" : auth.flavor;
}

/**
 * Định danh Jira của chủ token (089 D-1, D-2; `GET /rest/api/2/myself`). `key` (khoá người dùng, không đổi khi đổi username) và `name`
 * (username) 1–255 ký tự không ký tự điều khiển; `displayName` ≤ 255 ký tự hoặc `null`. Kiểm bằng `jiraIdentityOf` (Worklog domain).
 * `key`, `name` không bao giờ tới trình duyệt hay log.
 */
export interface JiraIdentity {
  readonly key: string;
  readonly name: string;
  readonly displayName: string | null;
}

/**
 * Kết quả `GET <baseUrl>/rest/api/2/myself` với `Authorization: Bearer <PAT>` (089 D-2). Không mang token, URL, host, thân response hay
 * `message` lỗi.
 * - `ok`: 2xx, JSON có `key` và `name` đúng dạng (`jiraIdentityOf`). `unauthorized`: 401. `forbidden`: 403.
 * - `redirect`: 3xx (không đi theo). `http`: mã 4xx/5xx khác. `not_jira`: 2xx sai dạng hoặc thân > 64 KiB. `unreachable`: không có response.
 */
export type JiraWhoAmI =
  | { readonly kind: "ok"; readonly identity: JiraIdentity }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "redirect"; readonly status: number }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

export interface JiraCallOptions {
  /** Thời gian chờ tối đa của cả lời gọi (kết nối + đọc thân). */
  readonly timeoutMs: number;
  /** Huỷ từ phía người gọi (vd request HTTP của admin bị đóng) → `unreachable` `timeout`. */
  readonly signal?: AbortSignal;
}

/**
 * Cổng Jira (088 D-4, ADR-0044). Mọi lời gọi chỉ tới `baseUrl` đã kiểm + đường dẫn cố định; không đi theo chuyển hướng,
 * không thử lại. Không ném cho ca dự kiến (mọi lỗi mạng → `unreachable`). Ngoài transaction.
 * (102 D-7) Tham số `auth` chọn biến thể: `JiraPat` → Server/DC (`Bearer`, REST v2 như mô tả từng phương thức); `JiraCloudAuth` → Cloud
 * (`Basic`, REST v3, `search/jql` phân trang `nextPageToken`, tác giả `accountId`, comment ADF). Rào an toàn và mã kết quả giống hệt.
 */
export interface JiraGateway {
  /** `GET <baseUrl>/rest/api/2/serverInfo`, không xác thực (088). Mỗi lần gọi đúng một request. */
  checkServer(baseUrl: JiraBaseUrl, opts: JiraCallOptions): Promise<JiraServerProbe>;
  /**
   * `GET <baseUrl>/rest/api/2/myself`, `Authorization: Bearer <token>`, `Accept: application/json` (089 D-2). Đúng một request; không đi
   * theo chuyển hướng (token không bao giờ rời origin của `baseUrl`), không thử lại (kể cả 401). Người gọi chỉ truyền địa chỉ đã gắn với
   * token lúc lưu (D-5): PAT đã lưu lấy qua `JiraCredentials` của Worklog.
   */
  whoAmI(baseUrl: JiraBaseUrl, auth: JiraAuth, opts: JiraCallOptions): Promise<JiraWhoAmI>;
  /**
   * Worklog (mọi tác giả) của các ticket khớp JQL `worklogAuthor = currentUser() AND worklogDate >= "<from>" AND worklogDate <= "<to>"`
   * (adapter dựng JQL; không nhận chuỗi JQL từ ngoài), 090 D-3/D-4: đúng một `GET …/rest/api/2/search` rồi tuần tự
   * `GET …/rest/api/2/issue/<key>/worklog` có phân trang. `Authorization: Bearer <token>`; không đi theo chuyển hướng, không thử lại;
   * lỗi ở bất kỳ request nào → cả lần đọc lỗi (không kết quả một phần). `opts.timeoutMs` là **hạn tổng** của cả lần đọc (mỗi request
   * còn bị giới hạn 10 giây). Người gọi chỉ truyền PAT lấy qua `JiraCredentials.forUser` cùng địa chỉ đã gắn. Ngoài transaction.
   */
  listWorklogs(baseUrl: JiraBaseUrl, auth: JiraAuth, window: JqlWindow, opts: JiraCallOptions): Promise<JiraWorklogRead>;
  /**
   * (096 D-7) `GET <baseUrl>/rest/api/2/issue/<key>?fields=summary`, `Authorization: Bearer <token>`: ticket tồn tại/xem được + summary cho
   * hộp xác nhận. `key` phải qua `isJiraIssueKey` (khoá sai là lỗi lập trình → ném). Đúng một request; không đi theo chuyển hướng, không
   * thử lại; thân ≤ 64 KiB. Người gọi chỉ truyền PAT lấy qua `JiraCredentials.forUser` cùng địa chỉ đã gắn. Ngoài transaction.
   */
  readIssue(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, opts: JiraCallOptions): Promise<JiraIssueRead>;
  /**
   * (096 D-7) `POST <baseUrl>/rest/api/2/issue/<key>/worklog`, `Content-Type: application/json`, thân **đúng ba khoá** dựng từ
   * `request` (`comment`, `started`, `timeSpentSeconds`; không bao giờ `author`, `updateAuthor`, `visibility`, `id`), không query param.
   * Đúng một request; không đi theo chuyển hướng, **không thử lại trong mọi trường hợp** (POST không idempotent); thân response ≤ 64 KiB.
   * Người gọi chỉ truyền PAT lấy qua `JiraCredentials.forUser`. Ngoài transaction.
   */
  addWorklog(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, request: WorklogWriteRequest, opts: JiraCallOptions): Promise<JiraWorklogWrite>;
  /**
   * (204 D-2) `GET <baseUrl>/rest/api/2/issue/<key>/worklog/<worklogId>`: đọc một worklog (mọi tác giả) trước khi sửa, và đọc lại sau lần sửa
   * chưa rõ kết quả. `key` qua `isJiraIssueKey`, `worklogId` qua `isJiraWorklogId` (sai là lỗi lập trình → ném). Đúng một request, cùng rào của
   * `readIssue`; thân ≤ 1 MiB (comment log tay có thể dài).
   */
  readWorklog(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogEntryRead>;
  /**
   * (204 D-2) `PUT <baseUrl>/rest/api/2/issue/<key>/worklog/<worklogId>?adjustEstimate=leave`, thân **đúng một khoá** `started`: chỉ đổi thời
   * điểm bắt đầu, không gửi `timeSpentSeconds`, `comment`, `visibility` hay tác giả (khoá vắng = Jira giữ nguyên). Đúng một request, không đi
   * theo chuyển hướng, không thử lại. `started` là giá trị tuyệt đối nên gửi lại không tạo gì mới. Cùng rào và cách kiểm tham số như trên.
   */
  updateWorklogStarted(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, started: JiraWorklogStarted, opts: JiraCallOptions): Promise<JiraWorklogUpdate>;
  /**
   * (207) `DELETE <baseUrl>/rest/api/2/issue/<key>/worklog/<worklogId>?adjustEstimate=auto`, không thân: xoá **vĩnh viễn** một worklog. Người gọi phải
   * vừa đọc worklog đó và chắc nó được xoá. Đúng một request, không đi theo chuyển hướng, không thử lại. Cùng rào và cách kiểm tham số như trên.
   */
  deleteWorklog(baseUrl: JiraBaseUrl, auth: JiraAuth, key: string, worklogId: string, opts: JiraCallOptions): Promise<JiraWorklogDelete>;
}

// ---- 090: đọc worklog (D-3) ----

/** Ngày lịch thuần `YYYY-MM-DD` dùng trong JQL (không múi giờ). Dựng bằng `jqlWindowOf` (Worklog domain). */
export type JqlDate = string & { readonly __brand: "JqlDate" };

/** Cửa sổ ngày của JQL `worklogDate >= from AND worklogDate <= to` (090 D-2): đã nới ±1 ngày quanh khoảng ngày VN được hỏi. */
export interface JqlWindow {
  readonly from: JqlDate;
  readonly to: JqlDate;
}

/**
 * Một worklog Jira (mọi tác giả) đã kiểm dạng bằng `jiraWorklogOf` (Worklog domain, 090 D-3). Chỉ giữ các trường này: comment chỉ dạng
 * chữ đã chuẩn hoá (113); không email, avatar, `updateAuthor`, `self`. `author.key`/`author.name` không bao giờ rời server.
 */
export interface JiraWorklog {
  /** Chuỗi chữ số. */
  readonly id: string;
  /** Qua `isJiraIssueKey`. */
  readonly issueKey: string;
  /** 1–255 ký tự, không ký tự điều khiển; sai/vắng/rỗng → `null`. */
  readonly issueSummary: string | null;
  readonly author: { readonly key: string | null; readonly name: string | null };
  /** ISO UTC (`…Z`), từ `parseJiraDateTime`. */
  readonly startedAt: string;
  /** Số nguyên ≥ 0. */
  readonly timeSpentSeconds: number;
  /**
   * (113 D-1) Description worklog: comment dạng chữ thuần đã qua `worklogDescriptionOf` (Server: chuỗi; Cloud: ADF → chữ ở adapter bằng
   * `adfPlainTextOf`); vắng/rỗng/sai dạng → `null`. Comment của worklog người khác bị bỏ cùng worklog đó trước khi rời application.
   */
  readonly comment: string | null;
}

/** Trần số ticket ứng viên (một trang search, 090 D-3/D-4): search `total` > 50 → `too_many_issues`. */
export const JIRA_WORKLOG_MAX_ISSUES = 50;
/** `maxResults` của mỗi trang `issue/{key}/worklog`. */
export const JIRA_WORKLOG_PAGE_SIZE = 1000;
/** Số trang worklog tối đa mỗi ticket; cần trang thứ 6 → `too_many_worklogs`. */
export const JIRA_WORKLOG_MAX_PAGES = 5;

/** Kết quả giới hạn của `listWorklogs` (090 D-3): không bao giờ là tổng một phần. */
export const JIRA_WORKLOG_LIMITS = ["too_large", "too_many_issues", "too_many_worklogs", "incomplete"] as const;
export type JiraWorklogLimit = (typeof JIRA_WORKLOG_LIMITS)[number];

/**
 * Kết quả `listWorklogs` (090 D-3). Không mang token, URL, host, JQL, thân response hay `message`. `requests` = số request HTTP đã gửi
 * (chỉ cho log `WORKLOG_READ`).
 * - `ok`: `issues` = số ticket ứng viên; `worklogs` = mọi worklog (mọi tác giả) của các ticket đó, đã kiểm dạng.
 * - `unauthorized` (401 ở bất kỳ request nào), `forbidden` (403), `redirect` (3xx, không đi theo), `http` (4xx/5xx khác),
 *   `not_jira` (2xx sai dạng), `too_large` (thân vượt giới hạn của endpoint), `too_many_issues` (search `total` > 50),
 *   `too_many_worklogs` (một ticket cần > 5 trang), `incomplete` (Jira không phân trang như mong đợi), `unreachable` (gồm hết hạn tổng
 *   hoặc huỷ → `timeout`).
 */
export type JiraWorklogRead = (
  | { readonly kind: "ok"; readonly issues: number; readonly worklogs: readonly JiraWorklog[] }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "redirect"; readonly status: number }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: JiraWorklogLimit }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason }
) & { readonly requests: number };

// ---- 096: đọc một ticket, ghi một worklog (D-7, ADR-0044 "Bổ sung 096") ----

/**
 * Kết quả `readIssue` (096 D-7). Không mang token, URL, host, thân response hay `message`.
 * - `ok`: 2xx, JSON có `key` đúng dạng; `summary` qua `jiraIssueSummaryOf` (sai/vắng → `null`). `not_found`: 404 (không tồn tại hoặc không
 *   xem được: Jira không phân biệt). `forbidden`: 403. `unauthorized`: 401. `redirect`: 3xx. `http`: mã khác. `not_jira`: 2xx sai dạng hoặc
 *   thân > 64 KiB. `unreachable`: không có response.
 */
export type JiraIssueRead =
  | { readonly kind: "ok"; readonly key: string; readonly summary: string | null }
  | { readonly kind: "not_found" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "redirect"; readonly status: number }
  | { readonly kind: "http"; readonly status: number }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

/** `started` gửi lên Jira (096 D-6): `YYYY-MM-DDTHH:mm:ss.SSS+0700` (offset tường minh, không `:`). Dựng bằng `worklogRequestsOf` (Worklog domain). */
export type JiraWorklogStarted = string & { readonly __brand: "JiraWorklogStarted" };

/** Một worklog cần ghi (096 D-6): adapter chỉ dựng thân từ đúng ba trường này (`worklogWriteBodyOf`), không nhận object tuỳ ý. */
export interface WorklogWriteRequest {
  /** Description của dòng nháp (nguyên văn sau chuẩn hoá của 095). */
  readonly comment: string;
  readonly started: JiraWorklogStarted;
  /** `durationMinutes × 60`. */
  readonly timeSpentSeconds: number;
}

/** Worklog Jira vừa tạo (096 D-7), đã kiểm dạng bằng `jiraWorklogOf`: không comment, `updateAuthor`, `self`. `author` không bao giờ rời server. */
export interface JiraCreatedWorklog {
  /** Chuỗi chữ số. */
  readonly id: string;
  /** ISO UTC, từ `parseJiraDateTime`. */
  readonly startedAt: string;
  readonly author: { readonly key: string | null; readonly name: string | null };
  readonly timeSpentSeconds: number;
}

/**
 * Kết quả `addWorklog` (096 D-7). Không mang token, URL, host hay thân thô; `messages` = thông điệp Jira đã làm sạch (`jiraMessagesOf`:
 * `errorMessages[]` + giá trị chuỗi của `errors{}`, bỏ ký tự điều khiển, ≤ 200 ký tự mỗi câu, ≤ 3 câu), chỉ tới response của chính người
 * dùng, không vào log hay DB.
 * - `created`: 2xx thân hợp lệ. `rejected`: 400. `forbidden`: 403. `not_found`: 404. `unauthorized`: 401. `redirect`: 3xx (không theo).
 *   `http`: mã 4xx/5xx khác. `not_jira`: 2xx thân sai dạng hoặc quá 64 KiB (**Jira có thể đã tạo**). `unreachable`: không có response
 *   (`timeout`/`network` có thể sau khi Jira đã nhận).
 */
export type JiraWorklogWrite =
  | { readonly kind: "created"; readonly worklog: JiraCreatedWorklog }
  | { readonly kind: "rejected"; readonly status: 400; readonly messages: readonly string[] }
  | { readonly kind: "forbidden"; readonly messages: readonly string[] }
  | { readonly kind: "not_found" }
  | { readonly kind: "unauthorized" }
  | { readonly kind: "redirect"; readonly status: number }
  | { readonly kind: "http"; readonly status: number; readonly messages: readonly string[] }
  | { readonly kind: "not_jira" }
  | { readonly kind: "unreachable"; readonly reason: JiraUnreachableReason };

// ---- 204: đọc một worklog, đổi thời điểm bắt đầu (ADR-0044 "Bổ sung 204") ----

/**
 * Kết quả `readWorklog` (204 D-2). Không mang token, URL, host hay thân thô.
 * - `ok`: 2xx, thân là worklog đúng dạng và đúng `id` đã hỏi; `restricted` = Jira giới hạn người xem worklog này (`visibility`);
 *   `richComment` = mô tả trên Jira có thứ mà `worklog.comment` (chữ thuần) không giữ: ảnh, thẻ link, định dạng… (Cloud; Server luôn `false`).
 * - `not_found`: 404 (ticket hay worklog không tồn tại hoặc không xem được). Các mã khác như `JiraIssueRead`.
 */
export type JiraWorklogEntryRead = { readonly kind: "ok"; readonly worklog: JiraWorklog; readonly restricted: boolean; readonly richComment: boolean } | Exclude<JiraIssueRead, { readonly kind: "ok" }>;

/**
 * Kết quả `updateWorklogStarted` (204 D-2): `updated` = 2xx, thân là worklog đúng dạng và đúng `id` (giá trị Jira trả **sau** khi sửa; người
 * gọi phải tự kiểm ngày). Còn lại như `JiraWorklogWrite`; `not_jira`, `redirect`, 5xx, `timeout`/`network` = không rõ Jira đã sửa chưa.
 */
export type JiraWorklogUpdate = { readonly kind: "updated"; readonly worklog: JiraWorklog } | Exclude<JiraWorklogWrite, { readonly kind: "created" }>;

// ---- 207: xoá một worklog (ADR-0044 "Bổ sung 207") ----

/**
 * Kết quả `deleteWorklog` (207): `deleted` = đúng 204. Còn lại như `JiraWorklogWrite`; `not_jira` (2xx khác), `redirect`,
 * 5xx, `timeout`/`network` = không rõ Jira đã xoá chưa. `not_found` cũng vậy: có thể vừa bị xoá, có thể Jira giấu vì thiếu quyền.
 */
export type JiraWorklogDelete = { readonly kind: "deleted" } | Exclude<JiraWorklogWrite, { readonly kind: "created" }>;
