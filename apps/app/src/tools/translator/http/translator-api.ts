import type { Context } from "hono";
import { z } from "zod";
import { jsonBodyOf, type ApiMethod, type ApiRouteMeta, type ApiRouter } from "../../../server/api-route.ts";
import type { GitHubIdentity } from "../../../shared/github-identity.ts";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import type { ViewerId } from "../../../shared/viewer.ts";
import type { BacklogQuery } from "../queries/backlog.ts";
import type { IssueListQuery } from "../queries/issue-list.ts";
import type { IssuePageQuery } from "../queries/issue-page.ts";
import type { IssueSubIssuesQuery } from "../queries/issue-sub-issues.ts";
import type { OnboardingQuery } from "../queries/onboarding.ts";
import type { ProjectManageQuery } from "../queries/project-manage.ts";
import type { QueueQuery } from "../queries/queue.ts";
import type { StatusQuery } from "../queries/status.ts";
import type { UnreadQuery } from "../queries/unread.ts";
import type { ViewingProjectQuery } from "../queries/viewing-project.ts";
import type { LoadIssueResult, OpenIssueResult } from "../contexts/tracking/application/load-issue-on-demand.ts";
import type { MarkAllRead, MarkIssueRead, MarkIssueUnread } from "../contexts/tracking/application/mark-read.ts";
import type { RelistenIssue } from "../contexts/tracking/application/relisten-issue.ts";
import type { MarkIssueInterested, RemoveIssueInterest } from "../contexts/tracking/application/issue-interest.ts";
import type { PinInboxIssue, UnpinInboxIssue } from "../contexts/tracking/application/inbox-pin.ts";
import type { AddProjectInput, AddProjectResult, ProjectAdder } from "../contexts/tracking/application/add-project.ts";
import type { InspectProjectResult } from "../contexts/tracking/application/inspect-project.ts";
import type { SelfGrantProjectResult, SelfGrantRequester } from "../contexts/tracking/application/self-grant-project.ts";
import type { SetBoardScanResult } from "../contexts/tracking/application/set-board-scan.ts";
import { boardScanInfo } from "../queries/project-info.ts";
import type { SetProjectRestrictedResult } from "../contexts/tracking/application/set-project-restricted.ts";
import type { SetMemberProjectOwnersResult } from "../contexts/tracking/application/set-member-project-owners.ts";
import type { SelectViewingProjectResult } from "../contexts/tracking/application/select-viewing-project.ts";
import type { SaveClaimableStatusesResult } from "../contexts/tracking/application/save-claimable-statuses.ts";
import { MAX_CLAIMABLE_STATUSES, MAX_STATUS_NAME_LENGTH } from "../contexts/tracking/domain/claimable-status.ts";
import type { SaveBacklogFilterResult } from "../contexts/tracking/application/save-backlog-filter.ts";
import { MAX_FILTER_NAME_LENGTH, MAX_FILTER_NAMES, type SavedBacklogFilter } from "../contexts/tracking/domain/saved-backlog-filter.ts";
import type { PreviewProjectRemovalResult, RemoveProjectResult } from "../contexts/tracking/application/remove-project.ts";
import type { AdvanceProjectActivitySeenResult } from "../contexts/tracking/application/advance-project-activity-seen.ts";
import type { ProjectRemover } from "../contexts/tracking/domain/project-removal.ts";
import type { ChangeCloseRuleInput, ChangeCloseRuleResult } from "../contexts/tracking/application/change-close-rule.ts";
import type { InspectCloseRuleResult } from "../contexts/tracking/application/inspect-close-rule.ts";
import type { CloseRuleEditor } from "../contexts/tracking/domain/close-rule-edit.ts";
import type { TranslateNowOptions, TranslateNowResult } from "../contexts/translation/application/translate-now.ts";
import type { TranslationRequester } from "../contexts/translation/domain/translation-job.ts";
import type { CancelIssueTranslationResult } from "../contexts/translation/application/cancel-issue-translation.ts";
import type { RetryFailedResult } from "../contexts/translation/application/translation-job-repository.port.ts";
import type { EnvironmentReport } from "../contexts/operations/domain/environment-report.ts";
import { registerContentCleanupApi, type ContentCleanupApiDeps } from "./content-cleanup-api.ts";
import { loadIssueResponse, openIssueResponse } from "./issue-load-response.ts";

/** Read model cho UI (ADR-0013); chỉ server HTTP dùng. */
export interface TranslatorQueries {
  issuePage: IssuePageQuery;
  /** 054a: quan hệ cha/con của một issue đã phân loại theo phạm vi người xem. */
  issueSubIssues: IssueSubIssuesQuery;
  issueList: IssueListQuery;
  /** Project đang xem + danh sách project (048): ô sidebar và màn `/projects`. */
  viewingProject: ViewingProjectQuery;
  /** Trang backlog (023): issue trên board của một project, chỉ đọc. */
  backlog: BacklogQuery;
  /** Chuông (006b): issue chưa đọc, chỉ đọc. */
  unread: UnreadQuery;
  /** Trang hàng đợi (006b): chỉ đọc. */
  queue: QueueQuery;
  /** Trang tình trạng + huy hiệu (009): chỉ đọc, không bao giờ kích hoạt kiểm môi trường. */
  status: StatusQuery;
  /** Màn onboarding + guard `/` (022): chỉ đọc. */
  onboarding: OnboardingQuery;
  /** (120a, D-7) Màn project của admin (`/admin/projects`) + huy hiệu mục nav "Project": chỉ đọc. */
  projectManage: ProjectManageQuery;
}

/** Phần của `Deps` mà route `/api/*` của translator dùng (028b D-3); `composition-root.ts` `Deps extends TranslatorApiDeps`. */
export interface TranslatorApiDeps {
  /** Read model cho `/api/issues*` (008, ADR-0013). */
  queries: TranslatorQueries;
  /**
   * Dịch ngay (011): use case ghi job; nhánh thật nudge worker sau commit khi có nội dung mới vào hàng đợi. (116, D-2) Nhận phạm vi
   * project + người bấm (luật key cố định lúc bấm).
   */
  translateNow: (issueId: string, options: TranslateNowOptions) => TranslateNowResult;
  /**
   * Mở issue bằng URL (011, ADR-0018): lấy chi tiết từ GitHub, ghi, in một dòng `[open-issue]`; nhánh thật nudge worker khi có `ContentChanged`.
   * (117) Nhận phạm vi project của người gọi: ngoài phạm vi → `out_of_scope`, không ghi.
   */
  openIssueByUrl: (url: string, scope: ProjectScope) => Promise<OpenIssueResult>;
  /**
   * Tải nội dung issue theo node id từ backlog (023, ADR-0022): như `openIssueByUrl`, in một dòng `[load-issue]`; nhánh thật nudge worker khi có
   * `ContentChanged`. (117) Nhận phạm vi: ngoài phạm vi → `out_of_scope`, không gọi GitHub.
   */
  loadIssue: (issueId: string, scope: ProjectScope) => Promise<LoadIssueResult>;
  /**
   * Đã đọc / chưa đọc (006b): use case ghi, mỗi cái một `UnitOfWork`; không cần nudge. 106: Quan tâm / Bỏ quan tâm (bản ghi tay theo
   * người xem, không event). 111: Ghim / Bỏ ghim ở Inbox (theo người xem, không event).
   */
  readState: {
    markRead: MarkIssueRead;
    markUnread: MarkIssueUnread;
    markAllRead: MarkAllRead;
    relisten: RelistenIssue;
    markInterested: MarkIssueInterested;
    removeInterest: RemoveIssueInterest;
    pinInbox: PinInboxIssue;
    unpinInbox: UnpinInboxIssue;
  };
  /**
   * Điều khiển hàng đợi dịch (006b): mỗi lệnh một `UnitOfWork`; sau commit abort lần dịch đang chạy của issue bị huỷ
   * và đánh thức worker (ADR-0020). Không cần worker chạy nền: fake cũng abort được job do `harness` bơm.
   */
  queue: {
    cancelIssueTranslation: (issueId: string) => CancelIssueTranslationResult;
    /** (116, D-3) Người bấm "Dịch lại" thành người yêu cầu của job (admin, luật `app`). */
    retryFailedJob: (jobId: number, requester: TranslationRequester) => RetryFailedResult;
    pause: () => void;
    resume: () => void;
  };
  /**
   * Kiểm project cho wizard (013b, ADR-0023): không ghi DB; nhánh thật in một dòng `[projects] INSPECT …`. (118, D-2) Nhận phạm vi của
   * người gọi: `only` thì kiểm danh sách owner cho phép và không trả `seq`/`source` của board ngoài phạm vi.
   */
  inspectProject: (url: string, scope: ProjectScope) => Promise<InspectProjectResult>;
  /**
   * Thêm project từ wizard (013b): `AddProject` (một `UnitOfWork`, không gọi GitHub); nhánh thật in một dòng `[projects] ADD …`
   * và, khi `added`, đánh thức poller sau commit để lần quét đầu (lấy mốc) chạy ngay. Fake không có scheduler: e2e gọi `harness.runPoll()`.
   * (118, D-2/D-4) Nhận người thêm (`userId` + phạm vi): ghi "Thêm bởi", phát `ProjectAdded` (cấp board cho member thêm, cùng transaction).
   */
  addProject: (input: AddProjectInput, adder: ProjectAdder) => AddProjectResult;
  /**
   * (119, D-2, ADR-0057) Member tự cấp board đã theo dõi, không hạn chế: `SelfGrantProject` (một `UnitOfWork`, không gọi GitHub; ghi lịch
   * sử tự cấp, phát `ProjectSelfGranted` → Identity cấp board cùng transaction). Nhánh thật in một dòng `[projects] SELF_GRANT …`.
   */
  selfGrantProject: (url: string, requester: SelfGrantRequester) => SelfGrantProjectResult;
  /**
   * (119, D-1) Admin đặt/bỏ "board hạn chế": `SetProjectRestricted` (một `UnitOfWork`, không event, không đụng quyền đã cấp). Nhánh thật
   * in một dòng `[projects] RESTRICTED …` với người đặt `by`.
   */
  setProjectRestricted: (seq: number, restricted: boolean, by: number) => SetProjectRestrictedResult;
  /** (018) Tạm dừng quét hoặc quét lại một board; quét lại thì nhánh thật đánh thức poller. */
  setBoardScan: (seq: number, paused: boolean, by: number) => SetBoardScanResult;
  /** (230) Dọn nội dung issue đã đóng: xem trước, bật, tắt. */
  contentCleanup: ContentCleanupApiDeps;
  /**
   * (118, D-1) Danh sách owner cho phép member tự thêm board: `list` đọc (không log), `set` chuẩn hoá rồi thay toàn bộ (`SetMemberProjectOwners`,
   * nhánh thật in `[projects] MEMBER_OWNERS count=<n>`).
   */
  memberProjectOwners: {
    list: () => readonly string[];
    set: (owners: readonly string[]) => SetMemberProjectOwnersResult;
  };
  /**
   * (120a, D-3, ADR-0056 QĐ 1) Gỡ board: `RemoveProject` (một `UnitOfWork`; handler `ProjectRemoved` của Translation, Notification,
   * Identity cùng transaction). Nhánh thật in một dòng `[projects] REMOVE …` (kèm số hàng quyền và link mời đã thu hồi).
   */
  removeProject: (seq: number, remover: ProjectRemover) => RemoveProjectResult;
  /** (120a, D-3) Xem trước gỡ board: cùng quyết định và kế hoạch dọn, chỉ đọc, không log. */
  previewProjectRemoval: (seq: number, viewer: ProjectRemover) => PreviewProjectRemovalResult;
  /**
   * (120b, D-2) Kiểm quy tắc đóng cho hộp sửa: `InspectCloseRule` (quyết định quyền sửa trước, từ chối thì không gọi GitHub; rồi
   * `describeProject`). Không ghi DB; nhánh thật in một dòng `[projects] CLOSE_RULE INSPECT …`.
   */
  inspectCloseRule: (seq: number, viewer: CloseRuleEditor) => Promise<InspectCloseRuleResult>;
  /**
   * (120b, D-3/D-4) Sửa quy tắc đóng: `ChangeCloseRule` (một `UnitOfWork`, không gọi GitHub, không event). Nhánh thật in một dòng
   * `[projects] CLOSE_RULE …` và, khi `changed`, đánh thức poller sau commit (quy tắc áp ở vòng quét kế tiếp). Fake không có
   * scheduler: e2e gọi `harness.runPoll()`.
   */
  changeCloseRule: (seq: number, input: ChangeCloseRuleInput, editor: CloseRuleEditor) => ChangeCloseRuleResult;
  /** (120a, D-7) Lưu mốc đã xem màn project của người xem (chỉ tiến; `upTo` sau giờ hiện tại → `in_future`). */
  advanceProjectsSeen: (viewer: ViewerId, upTo: string) => AdvanceProjectActivitySeenResult;
  /** Đổi project đang xem của người xem (048): `SelectViewingProject` (một `UnitOfWork`, không event, không log). */
  selectViewingProject: (viewer: ViewerId, seq: number, scope: ProjectScope) => SelectViewingProjectResult;
  /** (134) Lưu tập Status "có thể nhận" của người xem cho một board: `SaveClaimableStatuses` (một `UnitOfWork`, không event, không log). */
  saveClaimableStatuses: (viewer: ViewerId, seq: number, statuses: readonly string[], scope: ProjectScope) => SaveClaimableStatusesResult;
  /** (135) Lưu / bỏ bộ lọc Backlog của người xem cho một board: `SaveBacklogFilter` (một `UnitOfWork`, không event, không log). */
  saveBacklogFilter: (viewer: ViewerId, seq: number, filter: SavedBacklogFilter | null, scope: ProjectScope) => SaveBacklogFilterResult;
  /** Kiểm lại theo yêu cầu (`POST /api/status/checks`): `environmentChecks.run()`; nhánh thật còn in dòng `[check]` sau mỗi lần. */
  checkEnvironment: (options?: { shouldLog?: () => boolean }) => Promise<EnvironmentReport>;
}

/** `upTo` của lệnh đánh dấu đã đọc (006b): mốc ISO mà UI đã hiển thị. */
const isoInstant = z.string().datetime({ offset: true });
const markReadBody = z.object({ upTo: isoInstant.nullable() });
const markAllReadBody = z.object({ upTo: isoInstant });
/** `PUT /api/issues/:id/interest` (106): `true` = Quan tâm, `false` = Bỏ quan tâm. */
const interestBody = z.object({ interested: z.boolean() });
const inboxPinBody = z.object({ pinned: z.boolean() }).strict();

/**
 * `GET /api/backlog` (023): `project` là số hiệu nguyên dương, `state` ∈ open|closed|all. (134) `status` lặp lại được (mỗi giá trị
 * 1–100 ký tự, tối đa 50), `assignee` ∈ none, `view` ∈ claimable. (135) `label` lặp lại được (mỗi giá trị 1–100 ký tự, tối đa 50).
 */
const backlogQuery = z.object({
  project: z.string().regex(/^[1-9][0-9]{0,8}$/).optional(),
  state: z.enum(["open", "closed", "all"]).optional(),
  q: z.string().max(200).optional(),
  status: z.array(z.string().min(1).max(MAX_STATUS_NAME_LENGTH)).max(MAX_CLAIMABLE_STATUSES).optional(),
  assignee: z.literal("none").optional(),
  view: z.literal("claimable").optional(),
  label: z.array(z.string().min(1).max(MAX_FILTER_NAME_LENGTH)).max(MAX_FILTER_NAMES).optional(),
});

/** `PUT /api/backlog/saved-filter` (135): thân strict; `filter` strict hoặc `null` (bỏ bộ lọc đã lưu); tối đa 50 tên, mỗi tên ≤ 100 ký tự. */
const filterNames = z.array(z.string().max(MAX_FILTER_NAME_LENGTH)).max(MAX_FILTER_NAMES);
const savedFilterBody = z
  .object({
    project: z.number().int().positive(),
    filter: z
      .object({ state: z.enum(["open", "closed", "all"]), statuses: filterNames, labels: filterNames, unassigned: z.boolean(), claimable: z.boolean() })
      .strict()
      .nullable(),
  })
  .strict();

/** `PUT /api/backlog/claimable-statuses` (134): thân strict, tối đa 50 tên Status, mỗi tên ≤ 100 ký tự. */
const claimableStatusesBody = z
  .object({
    project: z.number().int().positive(),
    statuses: z.array(z.string().max(MAX_STATUS_NAME_LENGTH)).max(MAX_CLAIMABLE_STATUSES),
  })
  .strict();

/** `GET /api/issues` (010): `state` ∈ open|closed|all, `project` là số hiệu nguyên dương, `q` tối đa 200 ký tự; 107: `view` ∈ relevant|all. */
const issuesQuery = z.object({
  state: z.enum(["open", "closed", "all"]).optional(),
  view: z.enum(["relevant", "all"]).optional(),
  project: z.string().regex(/^[1-9][0-9]{0,8}$/).optional(),
  q: z.string().max(200).optional(),
});

/** `PUT /api/viewing-project` (048): `project` là số hiệu nguyên dương. */
const viewingProjectBody = z.object({ project: z.number().int().positive() });

const openByUrlBody = z.object({ url: z.string() });

// Wizard thêm project (013b, Q-6).
const inspectProjectBody = z.object({ url: z.string().min(1).max(2000) });
const addProjectBody = z.object({
  url: z.string().min(1).max(2000),
  statusField: z.string().min(1).max(100).nullable(),
  closedStatuses: z.array(z.string().min(1).max(100)).max(50),
});

/** (119, D-8) `POST /api/projects/self-grant`: thân strict `{ url }` cùng trần độ dài như inspect. */
const selfGrantBody = z.object({ url: z.string().min(1).max(2000) }).strict();
/** (119, D-8) `PUT /api/projects/:seq/restricted`: thân strict `{ restricted: boolean }`, trần byte nhỏ. */
const restrictedBody = z.object({ restricted: z.boolean() }).strict();
/** (018) `PUT /api/projects/:seq/scan`: thân strict, cùng trần byte. */
const boardScanBody = z.object({ paused: z.boolean() }).strict();
export const PROJECT_RESTRICTED_MAX_BODY_BYTES = 1024;

/**
 * (118, D-5) `PUT /api/projects/member-owners`: mảng chuỗi như admin gõ (mỗi dòng một mục, kể cả dòng trống, để `index` của
 * `invalid_owner` trỏ đúng dòng). Không trần độ dài từng chuỗi ở đây (chuỗi quá dài là `invalid_owner`); thân có trần byte.
 */
const memberOwnersBody = z.object({ owners: z.array(z.string()) }).strict();
export const MEMBER_OWNERS_MAX_BODY_BYTES = 16 * 1024;

/** (120a, D-8) `PUT /api/projects/manage/seen`: thân strict `{ upTo: ISO }`, trần byte nhỏ. */
const projectsSeenBody = z.object({ upTo: isoInstant }).strict();
export const PROJECTS_SEEN_MAX_BODY_BYTES = 1024;
/** `:seq` của route gỡ board (120a): số nguyên dương như `?project=` (023); khác → 404 như không tồn tại. */
const PROJECT_SEQ = /^[1-9][0-9]{0,8}$/;
const projectSeqOf = (c: Context): number | null => {
  const raw = c.req.param("seq") ?? "";
  return PROJECT_SEQ.test(raw) ? Number(raw) : null;
};
/**
 * (120b, D-5) `PUT /api/projects/:seq/close-rule`: thân strict; trần số mục và độ dài như `POST /api/projects`. `statusField = null`
 * là "không dùng field".
 */
const closeRuleBody = z
  .object({
    statusField: z.string().min(1).max(100).nullable(),
    closedStatuses: z.array(z.string().min(1).max(100)).max(50),
  })
  .strict();
/** (120b) Trần thân của `POST /api/projects/:seq/close-rule/inspect` (thân chỉ rỗng hoặc `{}`), như `BODY_OPTIONAL_MAX_BYTES`. */
export const CLOSE_RULE_INSPECT_MAX_BODY_BYTES = 1024;
/** Thân của `DELETE` `bodyOptional` (120a): chỉ rỗng hoặc `{}`. */
const emptyBody = z.object({}).strict();
const emptyOrNoBody = async (c: Context): Promise<boolean> => {
  const text = await c.req.text().catch(() => undefined);
  if (text === undefined) return false;
  if (text === "") return true;
  try {
    return emptyBody.safeParse(JSON.parse(text)).success;
  } catch {
    return false;
  }
};

/** 105 (D-6): login dùng để lọc liên quan; `null` = chưa khớp (không lọc). */
const relevantLoginOf = (github: GitHubIdentity): string | null => (github.state === "matched" ? github.login : null);

/** Đăng ký 43 route `/api/*` của translator (230: ba route `/api/issue-cleanup*`; 018: `PUT /api/projects/:seq/scan` mức `write`; 119: `POST /api/projects/self-grant` mức `scoped`, `PUT /api/projects/:seq/restricted` mức `write`; 120b: `POST /api/projects/:seq/close-rule/inspect`, `PUT /api/projects/:seq/close-rule`; 120a: `GET /api/projects/manage`, `PUT /api/projects/manage/seen`, `GET /api/projects/:seq/removal`, `DELETE /api/projects/:seq`; 118: `GET|PUT /api/projects/member-owners`; 103: thêm ba PUT đọc/chưa đọc mức `self`; 106: `PUT /api/issues/:id/interest` mức `self`; 111: `PUT /api/issues/:id/inbox-pin` mức `self`) theo đúng thứ tự cũ; mọi route `{ tool: "translator", access }`. `viewerOf` do `server/` truyền (029 chỉ sửa `currentViewer`). */
/**
 * (104) `githubIdentityOf` do `server/` truyền: GitHub identity của người gọi (kernel `GitHubIdentity`, translator không import
 * Identity): `GET /api/unread` trả dòng trạng thái chuông; 105 (D-6): khi `matched`, chuông và "Đánh dấu tất cả" (`/api/unread/mark-all-read`)
 * chỉ tính issue liên quan tới login đó; `unmatched` → như 104. 106: `GET /api/issues/:id` và `PUT /api/issues/:id/interest` trả `interest`
 * (nút Quan tâm) khi `matched`, `null` khi chưa khớp. 107: `GET /api/issues` lọc tab Liên quan tới tôi khi `matched` (lỗi tra = chưa khớp).
 * (116, D-2) `requesterOf` do `server/` truyền: người gọi + luật key (admin → `app`, member → `requester`); translator không import Identity.
 */
export function registerTranslatorApi(
  api: ApiRouter,
  deps: TranslatorApiDeps,
  viewerOf: (c: Context) => ViewerId,
  projectScopeOf: (c: Context) => ProjectScope,
  githubIdentityOf: (c: Context) => Promise<GitHubIdentity>,
  requesterOf: (c: Context) => TranslationRequester,
): void {
  api.route("GET", "/api/issues", { tool: "translator", access: "read" }, async (c) => {
    const parsed = issuesQuery.safeParse({ state: c.req.query("state"), project: c.req.query("project"), q: c.req.query("q"), view: c.req.query("view") });
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    // 107: tab Liên quan theo GitHub identity của người gọi; Inbox không hỏng vì Identity (như 106): lỗi tra coi như chưa khớp.
    const identity = await githubIdentityOf(c).catch((): GitHubIdentity => ({ state: "unmatched" }));
    return c.json(
      deps.queries.issueList.list({
        viewer: viewerOf(c),
        scope: projectScopeOf(c),
        relevantTo: relevantLoginOf(identity),
        ...(parsed.data.state !== undefined ? { state: parsed.data.state } : {}),
        ...(parsed.data.project !== undefined ? { project: Number(parsed.data.project) } : {}),
        ...(parsed.data.q !== undefined ? { q: parsed.data.q } : {}),
        ...(parsed.data.view !== undefined ? { view: parsed.data.view } : {}),
      }),
    );
  });
  api.route("GET", "/api/issues/:id", { tool: "translator", access: "read" }, async (c) => {
    const id = c.req.param("id");
    if (id === undefined) return c.json({ error: "issue_not_found" }, 404);
    // Trang đọc không hỏng vì Identity (106): lỗi tra GitHub identity chỉ làm mất nút Quan tâm.
    const identity = await githubIdentityOf(c).catch((): GitHubIdentity => ({ state: "unmatched" }));
    const relevantTo = relevantLoginOf(identity);
    // (116, D-7) Người xem so với người yêu cầu job để trả `translateNow.requesterKeyProblem` (Notice lỗi key của chính người yêu cầu).
    const view = deps.queries.issuePage.get(id, projectScopeOf(c), viewerOf(c), relevantTo, requesterOf(c).userId);
    return view ? c.json(view) : c.json({ error: "issue_not_found" }, 404);
  });
  // 054a: quan hệ cha/con (chỉ đọc). Issue không có hoặc ngoài phạm vi → 404 như `/api/issues/:id`.
  api.route("GET", "/api/issues/:id/sub-issues", { tool: "translator", access: "read" }, (c) => {
    const id = c.req.param("id");
    const view = id === undefined ? undefined : deps.queries.issueSubIssues.get(id, projectScopeOf(c));
    return view ? c.json(view) : c.json({ error: "issue_not_found" }, 404);
  });
  /**
   * (117, đóng "Để mở" của ADR-0053) Route mức `scoped` của translator chỉ đăng ký qua đây: handler nhận phạm vi project làm tham số, nên
   * không có route `scoped` nào quên kiểm phạm vi. Member có translator qua cổng; handler BẮT BUỘC đưa phạm vi vào use case, ngoài phạm vi
   * trả đúng như "không tồn tại" của route đó.
   */
  const scopedRoute = (method: ApiMethod, path: string, handler: (c: Context, scope: ProjectScope) => Response | Promise<Response>, extra: Omit<ApiRouteMeta, "tool" | "access"> = {}) =>
    api.route(method, path, { tool: "translator", access: "scoped", ...extra }, (c) => handler(c, projectScopeOf(c)));
  // (116, D-1/D-2, ADR-0053) Ngoài phạm vi trả đúng như không tồn tại (404). Luật key của người yêu cầu không cho key → 409 `ai_unavailable` + `reason`, không job.
  scopedRoute("POST", "/api/issues/:id/translate-now", (c, scope) => {
    const id = c.req.param("id");
    const result = id === undefined ? ({ kind: "issue_not_found" } as const) : deps.translateNow(id, { scope, requester: requesterOf(c) });
    switch (result.kind) {
      case "queued":
        return c.json({ queued: result.count });
      case "ai_unavailable":
        return c.json({ error: "ai_unavailable", reason: result.reason }, 409);
      case "issue_not_found":
        return c.json({ error: "issue_not_found" }, 404);
    }
  });
  // Đã đọc / chưa đọc + chuông (006b), theo người xem (103, D-4). GET không đổi dữ liệu. Lệnh đọc mức `self` là PUT (web dùng);
  // POST cùng đường dẫn giữ mức `write` (chỉ admin, 030 AC-19) và chạy cùng use case trên read state của chính người gọi.
  api.route("GET", "/api/unread", { tool: "translator", access: "read" }, async (c) => {
    const github = await githubIdentityOf(c);
    return c.json({ ...deps.queries.unread.get({ viewer: viewerOf(c), scope: projectScopeOf(c), relevantTo: relevantLoginOf(github) }), github });
  });
  const markRead = async (c: Context) => {
    const body = markReadBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.readState.markRead.run(viewerOf(c), c.req.param("id") ?? "", body.data.upTo, projectScopeOf(c));
    return result.kind === "ok" ? c.json({ unread: result.unread }) : c.json({ error: result.kind }, result.kind === "issue_not_found" ? 404 : 409);
  };
  const markUnread = (c: Context) => {
    const result = deps.readState.markUnread.run(viewerOf(c), c.req.param("id") ?? "", projectScopeOf(c));
    return result.kind === "ok" ? c.json({ unread: true }) : c.json({ error: result.kind }, result.kind === "issue_not_found" ? 404 : 409);
  };
  const markAllRead = async (c: Context) => {
    const body = markAllReadBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const relevantTo = relevantLoginOf(await githubIdentityOf(c));
    return c.json(deps.readState.markAllRead.run(viewerOf(c), body.data.upTo, projectScopeOf(c), relevantTo));
  };
  api.route("POST", "/api/issues/:id/read", { tool: "translator", access: "write", notUserAction: true }, markRead);
  api.route("PUT", "/api/issues/:id/read", { tool: "translator", access: "self", notUserAction: true }, markRead);
  api.route("POST", "/api/issues/:id/unread", { tool: "translator", access: "write" }, markUnread);
  api.route("PUT", "/api/issues/:id/unread", { tool: "translator", access: "self" }, markUnread);
  api.route("POST", "/api/unread/mark-all-read", { tool: "translator", access: "write" }, markAllRead);
  api.route("PUT", "/api/unread/mark-all-read", { tool: "translator", access: "self" }, markAllRead);
  // Quan tâm / Bỏ quan tâm (106): bản ghi tay của chính người gọi (mức `self`, cả member); trả `interest` như trang issue.
  api.route("PUT", "/api/issues/:id/interest", { tool: "translator", access: "self" }, async (c) => {
    const body = interestBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const id = c.req.param("id") ?? "";
    const viewer = viewerOf(c);
    const scope = projectScopeOf(c);
    const relevantTo = relevantLoginOf(await githubIdentityOf(c));
    const useCase = body.data.interested ? deps.readState.markInterested : deps.readState.removeInterest;
    if (useCase.run(viewer, id, scope).kind !== "ok") return c.json({ error: "issue_not_found" }, 404);
    const view = deps.queries.issuePage.getInterest(id, scope, viewer, relevantTo);
    return view ? c.json(view) : c.json({ error: "issue_not_found" }, 404);
  });
  // Ghim / Bỏ ghim ở Inbox (111): ghim của chính người gọi (mức `self`, cả member, cả người chưa khớp GitHub); không tra GitHub identity.
  api.route("PUT", "/api/issues/:id/inbox-pin", { tool: "translator", access: "self" }, async (c) => {
    const body = inboxPinBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const useCase = body.data.pinned ? deps.readState.pinInbox : deps.readState.unpinInbox;
    if (useCase.run(viewerOf(c), c.req.param("id") ?? "", projectScopeOf(c)).kind !== "ok") return c.json({ error: "issue_not_found" }, 404);
    return c.json({ pinned: body.data.pinned });
  });
  // Theo dõi lại issue đã huỷ dịch (006b). Không event, không dịch bù.
  api.route("POST", "/api/issues/:id/relisten", { tool: "translator", access: "write" }, (c) => {
    const result = deps.readState.relisten.run(c.req.param("id") ?? "");
    return result.kind === "ok" ? c.json({ listening: true }) : c.json({ error: "issue_not_found" }, 404);
  });
  // Hàng đợi dịch (006b). GET /api/queue chỉ admin (061: vận hành). GET không đổi dữ liệu; huỷ / dịch lại / tạm dừng / bật lại là POST riêng.
  api.route("GET", "/api/queue", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json(deps.queries.queue.get()));
  api.route("POST", "/api/issues/:id/cancel-translation", { tool: "translator", access: "write" }, (c) => {
    const result = deps.queue.cancelIssueTranslation(c.req.param("id") ?? "");
    return result.kind === "ok"
      ? c.json({ cancelledQueued: result.cancelledQueued, cancelledRunning: result.cancelledRunning })
      : c.json({ error: "issue_not_found" }, 404);
  });
  api.route("POST", "/api/queue/jobs/:jobId/retry", { tool: "translator", access: "write" }, (c) => {
    const raw = c.req.param("jobId") ?? "";
    if (!/^[0-9]+$/.test(raw)) return c.json({ error: "invalid_input" }, 400);
    const result = deps.queue.retryFailedJob(Number(raw), requesterOf(c));
    return result === "ok" ? c.json({ retried: true }) : c.json({ error: result === "not_found" ? "job_not_found" : "job_not_failed" }, result === "not_found" ? 404 : 409);
  });
  api.route("POST", "/api/queue/pause", { tool: "translator", access: "write" }, (c) => {
    deps.queue.pause();
    return c.json({ paused: true });
  });
  api.route("POST", "/api/queue/resume", { tool: "translator", access: "write" }, (c) => {
    deps.queue.resume();
    return c.json({ paused: false });
  });
  // Mở issue bằng URL (011, ADR-0018) và Tải nội dung từ backlog (023, ADR-0022): (117) mức `scoped`, member trong board được xem.
  // Ánh xạ kết quả theo phạm vi (D-3): ngoài phạm vi của `open-by-url` → 409 `issue_not_on_board`, của `:id/load` → 404 `issue_not_found`.
  scopedRoute("POST", "/api/issues/open-by-url", async (c, scope) => {
    const body = openByUrlBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const res = openIssueResponse(await deps.openIssueByUrl(body.data.url, scope), scope);
    return c.json(res.body, res.status);
  });
  scopedRoute("POST", "/api/issues/:id/load", async (c, scope) => {
    const res = loadIssueResponse(await deps.loadIssue(c.req.param("id") ?? "", scope), scope);
    return c.json(res.body, res.status);
  });
  api.route("GET", "/api/backlog", { tool: "translator", access: "read" }, (c) => {
    const parsed = backlogQuery.safeParse({
      project: c.req.query("project"),
      state: c.req.query("state"),
      q: c.req.query("q"),
      status: c.req.queries("status"),
      assignee: c.req.query("assignee"),
      view: c.req.query("view"),
      label: c.req.queries("label"),
    });
    if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
    return c.json(
      deps.queries.backlog.get({
        viewer: viewerOf(c),
        // (120a, D-7) `project.addedByMe`: nút "Gỡ board" của member là người thêm.
        viewerUserId: requesterOf(c).userId,
        scope: projectScopeOf(c),
        ...(parsed.data.project !== undefined ? { project: Number(parsed.data.project) } : {}),
        ...(parsed.data.state !== undefined ? { state: parsed.data.state } : {}),
        ...(parsed.data.q !== undefined ? { q: parsed.data.q } : {}),
        // 134: lọc Status, chưa assign ai, "Việc có thể nhận".
        ...(parsed.data.status !== undefined ? { statuses: parsed.data.status } : {}),
        ...(parsed.data.assignee === "none" ? { unassigned: true } : {}),
        ...(parsed.data.view !== undefined ? { view: parsed.data.view } : {}),
        // 135: lọc label (có đủ).
        ...(parsed.data.label !== undefined ? { labels: parsed.data.label } : {}),
      }),
    );
  });
  // 134: tập Status "có thể nhận" của người xem cho một board (mức `self`, như project đang xem).
  api.route("PUT", "/api/backlog/claimable-statuses", { tool: "translator", access: "self" }, async (c) => {
    const body = claimableStatusesBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.saveClaimableStatuses(viewerOf(c), body.data.project, body.data.statuses, projectScopeOf(c));
    if (result.kind === "project_not_found") return c.json({ error: "project_not_found" }, 404);
    return c.json({ project: result.seq, statuses: result.statuses });
  });
  // 135: bộ lọc Backlog đã lưu của người xem cho project đang xem (`beforeLoad` của `/backlog` đọc trước khi vào trang).
  api.route("GET", "/api/backlog/saved-filter", { tool: "translator", access: "read" }, (c) =>
    c.json(deps.queries.backlog.savedFilter({ viewer: viewerOf(c), scope: projectScopeOf(c) })),
  );
  // 135: lưu / bỏ bộ lọc Backlog của người xem cho một board (mức `self`, như tập Status có thể nhận).
  api.route("PUT", "/api/backlog/saved-filter", { tool: "translator", access: "self" }, async (c) => {
    const body = savedFilterBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.saveBacklogFilter(viewerOf(c), body.data.project, body.data.filter, projectScopeOf(c));
    if (result.kind === "project_not_found") return c.json({ error: "project_not_found" }, 404);
    return c.json({ project: result.seq, filter: result.filter });
  });
  // Màn onboarding + guard `/` (022): chỉ đọc cấu hình.
  api.route("GET", "/api/onboarding", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json(deps.queries.onboarding.get()));
  // Trang tình trạng (009). GET không bao giờ kích hoạt kiểm (spawn); chỉ POST (write) mới chạy.
  api.route("GET", "/api/status", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json(deps.queries.status.get()));
  api.route("GET", "/api/status/summary", { tool: "translator", access: "read", adminOnly: true }, (c) => c.json(deps.queries.status.summary()));
  api.route("POST", "/api/status/checks", { tool: "translator", access: "write", notUserAction: true }, async (c) => {
    await deps.checkEnvironment(); // không bao giờ reject
    return c.json(deps.queries.status.environment());
  });
  // Wizard thêm project (013b, ADR-0023). `inspect` là POST dù không ghi DB: nó chạy lệnh ngoài theo yêu cầu (như `status/checks`).
  // (118, D-5, ADR-0055) Mức `scoped`: member có translator kiểm/thêm board của owner admin cho phép; phạm vi quyết định kiểm owner và
  // chỉ trả `seq`/`source` của board trong phạm vi. `owner_not_allowed`, `tracked_not_granted` → 409 chỉ có `error` (admin không gặp).
  // (119, D-8) Board đang theo dõi ngoài phạm vi, không hạn chế → 409 `self_grantable` + `title` (không `seq`/`source`; admin không gặp).
  scopedRoute("POST", "/api/projects/inspect", async (c, scope) => {
    const body = inspectProjectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = await deps.inspectProject(body.data.url, scope);
    switch (result.kind) {
      case "invalid":
        return c.json({ error: result.reason }, 400);
      case "already_tracked":
        return c.json({ error: "already_tracked", seq: result.seq, source: result.source }, 409);
      case "owner_not_allowed":
      case "tracked_not_granted":
        return c.json({ error: result.kind }, 409);
      case "self_grantable":
        return c.json({ error: "self_grantable", title: result.title }, 409);
      case "github_failed":
        return result.reason === "project_not_found" ? c.json({ error: "project_not_found" }, 404) : c.json({ error: "github_failed", reason: result.reason }, 502);
      case "ok": {
        const { ref, description, suggestion } = result;
        return c.json({
          project: { owner: ref.owner, ownerType: ref.ownerType, number: ref.number, title: description.title },
          itemCount: description.itemCount,
          sample: description.sample,
          fields: description.singleSelectFields.map((f) => ({ name: f.name, options: f.options.map((o) => o.name) })),
          suggestion,
        });
      }
    }
  });
  scopedRoute("POST", "/api/projects", async (c, scope) => {
    const body = addProjectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    // Người thêm = người gọi (D-5): ghi "Thêm bởi", board được cấp cho member trong cùng transaction.
    const result = deps.addProject(body.data, { userId: requesterOf(c).userId, scope });
    switch (result.kind) {
      case "invalid":
        return c.json({ error: result.reason }, 400);
      case "already_tracked":
        return c.json({ error: "already_tracked", seq: result.seq, source: result.source }, 409);
      case "owner_not_allowed":
      case "tracked_not_granted":
        return c.json({ error: result.kind }, 409);
      case "self_grantable":
        return c.json({ error: "self_grantable", title: result.title }, 409);
      case "added":
        return c.json({ seq: result.seq, reactivated: result.reactivated });
    }
  });
  // (119, D-8, ADR-0053, ADR-0057) Member tự cấp board đang theo dõi, không hạn chế: route `scoped` thứ chín. Người tự cấp = người gọi.
  // Board trong phạm vi → 409 `already_tracked` (như inspect); board hạn chế → 409 `tracked_not_granted` (như 118, không lộ cờ).
  // Tín hiệu đẩy 2xx: mọi chủ đề translator kèm `admin.members` (`EXTRA_TOPICS`).
  scopedRoute("POST", "/api/projects/self-grant", async (c, scope) => {
    const body = selfGrantBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.selfGrantProject(body.data.url, { userId: requesterOf(c).userId, scope });
    switch (result.kind) {
      case "invalid":
        return c.json({ error: result.reason }, 400);
      case "already_tracked":
        return c.json({ error: "already_tracked", seq: result.seq, source: result.source }, 409);
      case "owner_not_allowed":
      case "not_tracked":
      case "tracked_not_granted":
        return c.json({ error: result.kind }, 409);
      case "granted":
        return c.json({ seq: result.seq });
    }
  });
  // (118, D-1/D-5) Danh sách owner cho phép member tự thêm board: đọc cho mọi người có translator (web hiện lối vào, gợi ý owner),
  // đặt chỉ admin (`write`). Tín hiệu đẩy của PUT 2xx: mọi chủ đề translator (gồm `translator.projects`), như mọi route `write` (052).
  api.route("GET", "/api/projects/member-owners", { tool: "translator", access: "read" }, (c) => c.json({ owners: deps.memberProjectOwners.list() }));
  api.route("PUT", "/api/projects/member-owners", { tool: "translator", access: "write", maxBodyBytes: MEMBER_OWNERS_MAX_BODY_BYTES, notUserAction: true }, async (c) => {
    const body = memberOwnersBody.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.memberProjectOwners.set(body.data.owners);
    if (result.ok) return c.json({ owners: result.owners });
    return result.error === "invalid_owner" ? c.json({ error: "invalid_owner", index: result.index }, 400) : c.json({ error: "too_many" }, 400);
  });
  // (120a, D-7/D-8, ADR-0056 QĐ 6) Màn project của admin: danh sách board + mục mới; mốc đã xem chỉ tiến, không nhận thời điểm tương lai.
  // Tín hiệu đẩy của PUT 2xx: mọi chủ đề translator (gồm `translator.projects`, huy hiệu làm mới), như mọi route `write` (052).
  api.route("GET", "/api/projects/manage", { tool: "translator", access: "read", adminOnly: true }, (c) =>
    c.json(deps.queries.projectManage.get({ viewer: viewerOf(c), viewerUserId: requesterOf(c).userId })),
  );
  api.route("PUT", "/api/projects/manage/seen", { tool: "translator", access: "write", maxBodyBytes: PROJECTS_SEEN_MAX_BODY_BYTES, notUserAction: true }, async (c) => {
    const body = projectsSeenBody.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.advanceProjectsSeen(viewerOf(c), body.data.upTo);
    return result.kind === "ok" ? c.json({ seenUpTo: result.seenUpTo }) : c.json({ error: "invalid_input" }, 400);
  });
  // (120a, D-8, ADR-0056 QĐ 7) Xem trước gỡ board: `read` (member có translator), handler đưa phạm vi vào use case (ngoài phạm vi = 404
  // như không tồn tại). Số member mất quyền chỉ trả cho admin (phạm vi `all`).
  api.route("GET", "/api/projects/:seq/removal", { tool: "translator", access: "read" }, (c) => {
    const seq = projectSeqOf(c);
    if (seq === null) return c.json({ error: "project_not_found" }, 404);
    const scope = projectScopeOf(c);
    const result = deps.previewProjectRemoval(seq, { userId: requesterOf(c).userId, scope });
    switch (result.kind) {
      case "project_not_found":
        return c.json({ error: "project_not_found" }, 404);
      case "denied":
        return c.json({ seq: result.seq, title: result.title, removable: false, reason: result.reason });
      case "ok":
        return c.json({
          seq: result.seq,
          title: result.title,
          removable: true,
          purge: result.purge,
          keep: result.keep,
          ...(scope.kind === "all" ? { memberCount: result.memberCount } : {}),
        });
    }
  });
  // (120a, D-8, ADR-0053) Gỡ board: route `scoped` thứ sáu; ngoài phạm vi → 404 như không tồn tại; từ chối → 409 với mã lý do.
  scopedRoute(
    "DELETE",
    "/api/projects/:seq",
    async (c, scope) => {
      if (!(await emptyOrNoBody(c))) return c.json({ error: "invalid_input" }, 400);
      const seq = projectSeqOf(c);
      if (seq === null) return c.json({ error: "project_not_found" }, 404);
      const result = deps.removeProject(seq, { userId: requesterOf(c).userId, scope });
      switch (result.kind) {
        case "project_not_found":
          return c.json({ error: "project_not_found" }, 404);
        case "denied":
          return c.json({ error: result.reason }, 409);
        case "removed":
          return c.json({ seq: result.seq, purgedIssues: result.purged, keptIssues: result.kept });
      }
    },
    { bodyOptional: true, notUserAction: true },
  );
  // (120b, D-5, ADR-0053) Kiểm quy tắc đóng cho hộp sửa: `POST` dù không ghi DB (chạy `gh` theo yêu cầu, như `POST /api/projects/inspect`;
  // `scoped` không nhận `GET`). Thân chỉ rỗng hoặc `{}` (vẫn bắt `Content-Type: application/json`: `bodyOptional` chỉ đi với PUT/DELETE,
  // ADR-0044). Ngoài phạm vi → 404 như không tồn tại; từ chối → 409 với mã lý do, không gọi GitHub; lỗi GitHub (kể cả GitHub không
  // thấy board) → 502.
  scopedRoute(
    "POST",
    "/api/projects/:seq/close-rule/inspect",
    async (c, scope) => {
      if (!(await emptyOrNoBody(c))) return c.json({ error: "invalid_input" }, 400);
      const seq = projectSeqOf(c);
      if (seq === null) return c.json({ error: "project_not_found" }, 404);
      const result = await deps.inspectCloseRule(seq, { userId: requesterOf(c).userId, scope });
      switch (result.kind) {
        case "project_not_found":
          return c.json({ error: "project_not_found" }, 404);
        case "denied":
          return c.json({ error: result.reason }, 409);
        case "github_failed":
          return c.json({ error: "github_failed", reason: result.reason }, 502);
        case "ok":
          return c.json({ seq: result.seq, title: result.title, rule: result.rule, fields: result.fields, suggestion: result.suggestion });
      }
    },
    { maxBodyBytes: CLOSE_RULE_INSPECT_MAX_BODY_BYTES, notUserAction: true },
  );
  // (120b, D-5, ADR-0053) Sửa quy tắc đóng: ngoài phạm vi → 404; từ chối → 409; lưu không đổi gì vẫn 200 (`changed: false`).
  scopedRoute("PUT", "/api/projects/:seq/close-rule", async (c, scope) => {
    const body = closeRuleBody.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const seq = projectSeqOf(c);
    if (seq === null) return c.json({ error: "project_not_found" }, 404);
    const result = deps.changeCloseRule(seq, body.data, { userId: requesterOf(c).userId, scope });
    switch (result.kind) {
      case "invalid":
        return c.json({ error: result.reason }, 400);
      case "project_not_found":
        return c.json({ error: "project_not_found" }, 404);
      case "denied":
        return c.json({ error: result.reason }, 409);
      case "changed":
        return c.json({ seq: result.seq, rule: result.rule, changed: result.changed });
    }
  }, { notUserAction: true });
  // (119, D-1/D-8, ADR-0057 QĐ 2) Admin đặt/bỏ "board hạn chế" (`write`; member 403). `:seq` chỉ khớp số (không che
  // `PUT /api/projects/manage/seen`: đường dẫn khác đoạn cuối); `:seq` không phải số nguyên dương → 404 như không tồn tại.
  api.route("PUT", "/api/projects/:seq/restricted", { tool: "translator", access: "write", maxBodyBytes: PROJECT_RESTRICTED_MAX_BODY_BYTES, notUserAction: true }, async (c) => {
    const body = restrictedBody.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const seq = projectSeqOf(c);
    if (seq === null) return c.json({ error: "project_not_found" }, 404);
    const result = deps.setProjectRestricted(seq, body.data.restricted, requesterOf(c).userId);
    return result.kind === "ok" ? c.json({ seq: result.seq, restricted: result.restricted }) : c.json({ error: "project_not_found" }, 404);
  });
  // (018, ADR-0088) Admin tạm dừng quét hoặc quét lại một board; gọi lặp vẫn 200.
  api.route("PUT", "/api/projects/:seq/scan", { tool: "translator", access: "write", maxBodyBytes: PROJECT_RESTRICTED_MAX_BODY_BYTES, notUserAction: true }, async (c) => {
    const body = boardScanBody.safeParse(await jsonBodyOf(c));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const seq = projectSeqOf(c);
    const result = seq === null ? null : deps.setBoardScan(seq, body.data.paused, requesterOf(c).userId);
    return result?.kind === "ok" ? c.json({ seq: result.seq, scan: boardScanInfo(result) }) : c.json({ error: "project_not_found" }, 404);
  });
  // Project đang xem (048, ADR-0029): lưu theo người xem; GET của các màn theo board đọc lại qua read model.
  api.route("GET", "/api/viewing-project", { tool: "translator", access: "read" }, (c) => c.json(deps.queries.viewingProject.get({ viewer: viewerOf(c), scope: projectScopeOf(c) })));
  api.route("PUT", "/api/viewing-project", { tool: "translator", access: "self", notUserAction: true }, async (c) => {
    const body = viewingProjectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "invalid_input" }, 400);
    const result = deps.selectViewingProject(viewerOf(c), body.data.project, projectScopeOf(c));
    if (result.kind === "project_not_found") return c.json({ error: "project_not_found" }, 404);
    const { seq, title, owner, ownerType, number } = result.project;
    return c.json({ project: { seq, title, owner, ownerType, number } });
  });
  registerContentCleanupApi(api, deps.contentCleanup, (c) => requesterOf(c).userId);
}
