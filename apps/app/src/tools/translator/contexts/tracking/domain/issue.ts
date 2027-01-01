import type { ProjectKey } from "./github-view.ts";
import type { CloseRule } from "./close-rule.ts";
import type { PollRecordStatus } from "./poll-record.ts";
import type { AssigneeSet } from "./assignee-change.ts";
import type { BoardScan } from "./board-scan.ts";

/** Khoá ổn định của project suy từ cấu hình: `<ownerType>:<owner>/<number>`. */
export function trackedProjectId(ref: ProjectKey): string {
  return `${ref.ownerType}:${ref.owner}/${ref.number}`;
}

/** Nguồn của hàng project (013a): `config` do đồng bộ cấu hình quản lý; `app` dành cho wizard 013b. */
export type ProjectSource = "config" | "app";

/**
 * "Thêm bởi" (118, ADR-0055 QĐ 3): người thêm project từ UI (admin hoặc member, `userId` của Identity, mờ với Tracking) và lúc thêm
 * (ISO UTC từ `Clock`). Theo dõi lại ghi đè.
 */
export interface AddedBy {
  readonly userId: number;
  readonly at: string;
}

/** Project (013a): `CloseRule`, số hiệu `seq`, nguồn, trạng thái theo dõi và trạng thái chạy. */
export interface TrackedProject extends CloseRule {
  readonly id: string;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  readonly baselinedAt: string | null; // null = chưa lấy mốc
  readonly lastPolledAt: string | null;
  /** Tên project (`ProjectV2.title`, 007); null = chưa biết. */
  readonly title: string | null;
  /** Số hiệu project: nguyên dương, duy nhất, không dùng lại; dùng trong dòng `[poll] … project=<seq>`. */
  readonly seq: number;
  readonly source: ProjectSource;
  /** Thời điểm bỏ khỏi cấu hình; null = đang theo dõi. */
  readonly removedAt: string | null;
  /** Bản ghi poll gần nhất của project (013a); null = chưa poll. */
  readonly lastPoll: { readonly finishedAt: string; readonly status: PollRecordStatus; readonly reason?: string } | null;
  /** "Thêm bởi" (118): người thêm từ UI + lúc thêm; null = hàng do cấu hình tạo hoặc thêm trước 118. */
  readonly addedBy: AddedBy | null;
  /**
   * "Board hạn chế" (119, ADR-0057 QĐ 1): member không tự cấp được quyền xem board này. Chỉ chặn tự cấp; không đổi quyền đã cấp, Thêm
   * project, Gỡ board, poll. Mặc định theo đường ghi (`defaultRestricted`), admin đổi bằng `SetProjectRestricted`.
   */
  readonly restricted: boolean;
  /** Đang quét, tạm dừng, hay chờ quét bù (018). */
  readonly scan: BoardScan;
}

/** Issue trên board (013a): quan hệ issue ↔ project. `closed` theo `CloseRule` của project đó; `onBoard = false` khi issue đã rời board. */
export interface ProjectIssue {
  readonly projectId: string;
  readonly issueId: string;
  readonly closed: boolean;
  readonly onBoard: boolean;
  /**
   * Status trên board (054a): tên option Status của item trên board này ở lần quét gần nhất; `null` = không đọc field (quy tắc đóng
   * không có cột đóng), field không có / không phải single select, item chưa có giá trị. Khi ghi: vắng (`undefined`) = giữ giá trị đang lưu.
   */
  readonly status?: string | null;
}

/** Thẻ issue (023, ADR-0022): thông tin hiển thị lấy từ lần quét board. Chỉ để liệt kê backlog, không tham gia quyết định theo dõi. */
export interface IssueCard {
  readonly issueId: string;
  readonly repo: string;
  readonly number: number;
  readonly url: string;
  readonly title: string;
  /** `Issue.updatedAt` của lần quét gần nhất. */
  readonly ghUpdatedAt: string;
}

/** Một dòng backlog của project: issue nằm trên board, đóng theo board này, thẻ (nếu có). */
export interface OnBoardIssue {
  readonly issue: StoredIssue;
  /** Đóng trên board này (`ProjectIssue.closed`), khác đóng hiệu lực. */
  readonly closedOnBoard: boolean;
  readonly card: IssueCard | null;
  /** 134: Status trên board này (`project_issue.status`, 054a); `null` khi board không có field Status hoặc item chưa có giá trị. */
  readonly status: string | null;
  /** 134: tập assignee quan sát ở lần quét (105, `issue_assignee_set`); `null` = chưa quan sát. */
  readonly assigneeSet: AssigneeSet | null;
  /** 135: tên label quan sát ở lần quét (`issue_label_set`, thứ tự GitHub); `null` = chưa quan sát. */
  readonly labels: readonly string[] | null;
}

/** 135: tập label của một Issue ở lần quét: `names` tối đa 20 theo thứ tự GitHub, `total` = `labels.totalCount`. */
export interface LabelSet {
  readonly names: readonly string[];
  readonly total: number;
}

/** 135: hai tập label giống nhau: cùng tên theo cùng thứ tự và cùng `total`. */
export function sameLabelSet(a: LabelSet, b: LabelSet): boolean {
  return a.total === b.total && a.names.length === b.names.length && a.names.every((n, i) => n === b.names[i]);
}

/** `ProjectIssue` kèm trạng thái của project, để tính đóng hiệu lực và "ai giữ mốc". */
export interface IssueBoard extends ProjectIssue {
  /** Status trên board (054a), luôn đọc ra (`null` khi chưa có). */
  readonly status: string | null;
  /** Project đang theo dõi (`removedAt = null`). */
  readonly projectActive: boolean;
  /** Project đang theo dõi và đang được quét (018): `false` thì `closed`, `onBoard`, `status` là của lúc tạm dừng. */
  readonly projectScanned: boolean;
  /** Project đã lấy mốc. */
  readonly projectBaselined: boolean;
}

/** `StoredIssue` = dạng lưu của aggregate `Issue` (tracking.md): giữ tên này vì chưa gồm `Content`. Issue đã lưu. `contentsLoaded = false` = issue chỉ có mốc, ba trường sau là null. */
export interface StoredIssue {
  readonly id: string;
  /** Project gốc (013a): project đã lưu issue lần đầu, không bao giờ đổi. */
  readonly projectId: string;
  readonly ghUpdatedAt: string;
  /** Đóng hiệu lực (013a): đóng trên mọi board đang tính. */
  readonly closed: boolean;
  readonly contentsLoaded: boolean;
  readonly repo: string | null;
  readonly number: number | null;
  readonly url: string | null;
  readonly assignees: readonly string[] | null;
  /**
   * 006b (ADR-0020): `false` = không theo dõi (không dịch tự động, không toast; vẫn lưu nội dung im lặng).
   * Vắng mặt = theo dõi (cột NULL; project listen là 018). `saveIssue` không bao giờ ghi trường này, chỉ `setListening`.
   */
  readonly listening?: boolean;
  /**
   * 229 "Đóng từ lúc": lần đầu app thấy issue đóng hiệu lực mà từ đó chưa thấy mở lại (ISO UTC từ `Clock`, không phải giờ đóng của
   * GitHub). Vắng mặt = đang mở, hoặc đang đóng mà chưa ghi. `saveIssue` không đặt trường này, chỉ `setIssueClosed` và `startClosedSince`.
   */
  readonly closedSince?: string;
  /**
   * 230: lần cuối app dọn nội dung (body, comment và bản dịch của chúng) của issue này. Còn giữ sau khi có người tải lại, cho tới khi issue mở lại và
   * được dịch bù; muốn biết nội dung có đang thiếu không thì hỏi `hasCleanedContents`. `contentsLoaded` vẫn là `true`: issue này từng được tải, không
   * phải issue chỉ có mốc. `saveIssue` không đụng; chỉ `cleanContents` và `restoreContents`.
   */
  readonly contentsCleanedAt?: string;
  /** 230: lần cuối có người tự tải nội dung (không phải poll). `saveIssue` không đụng; chỉ `setContentsFetched`. */
  readonly contentsFetchedAt?: string;
}

/** 230 "Issue đã dọn": nội dung đã bị dọn và chưa ai tải lại từ lúc đó. */
export function hasCleanedContents(issue: Pick<StoredIssue, "contentsCleanedAt" | "contentsFetchedAt">): boolean {
  const { contentsCleanedAt: cleaned, contentsFetchedAt: fetched } = issue;
  return cleaned !== undefined && (fetched === undefined || Date.parse(fetched) < Date.parse(cleaned));
}

/** Hiệu lực `issue.listening ?? true`. */
export function isListening(issue: Pick<StoredIssue, "listening">): boolean {
  return issue.listening !== false;
}
