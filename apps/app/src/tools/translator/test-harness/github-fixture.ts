import type { GitHubIssueSnapshot, ProjectRef } from "../shared/ports/github-gateway.port.ts";

/**
 * Dữ liệu một board Projects v2 giả. Dùng chung cho `FakeGitHub` (trong bộ nhớ) và `fake-gh.mjs` (mức process)
 * để contract test chạy cùng fixture cho cả hai adapter.
 */
export interface FixtureStatusOption {
  readonly name: string;
  readonly optionId: string;
}

export interface FixtureStatusField {
  readonly name: string;
  readonly kind: "single_select" | "text";
  readonly options: readonly FixtureStatusOption[];
}

export type FixtureItem =
  | {
      readonly kind: "issue";
      readonly issue: GitHubIssueSnapshot;
      /** item.updatedAt của project item; cố ý có thể khác Issue.updatedAt. */
      readonly itemUpdatedAt?: string;
      readonly state?: "OPEN" | "CLOSED"; // mặc định OPEN
      /** Tên option Status của item; bỏ trống = chưa có giá trị. */
      readonly status?: string;
    }
  | { readonly kind: "pullRequest" }
  | { readonly kind: "draftIssue" }
  | { readonly kind: "inaccessible" };

export interface GitHubFixture {
  /** `title` = `ProjectV2.title`; bỏ trống = board không trả tên (ProjectScan.title = null). */
  readonly project: ProjectRef & { readonly title?: string | null };
  readonly statusField: FixtureStatusField | null;
  readonly items: readonly FixtureItem[];
  /** Issue tồn tại (đọc được bằng nodes(ids)) nhưng không nằm trên board. */
  readonly extraIssues?: readonly GitHubIssueSnapshot[];
  /** 110: login có trên máy GitHub giả (chỉ `fake-gh.mjs`, operation `UserLookup`); mặc định rỗng. */
  readonly users?: readonly string[];
  /** 054a: `Issue.state` của issue trong `extraIssues` (thẻ con ngoài board); vắng = OPEN. */
  readonly extraIssueStates?: Readonly<Record<string, "OPEN" | "CLOSED">>;
  /**
   * 053/054a: nodeId cha → nodeId con theo thứ tự GitHub (Sub-issues gốc). Id không có trong `items`/`extraIssues` = node không đọc
   * được (null). `fake-gh.mjs` (operation `SubIssueScan`, và `ScanProject` khi query có `subIssues`) và `FakeGitHub`
   * (`scanProject(…, { relations: true })`, tra qua mọi board đã nạp) đều đọc.
   */
  readonly subIssues?: Readonly<Record<string, readonly string[]>>;
  /** 053: nodeId → nodeId được theo dõi (tracked issues; chỉ `fake-gh.mjs`). */
  readonly trackedIssues?: Readonly<Record<string, readonly string[]>>;
  /**
   * 135a/135: nodeId → tên label theo thứ tự GitHub; vắng = không label. `fake-gh.mjs` (query có `labels(`) và `FakeGitHub`
   * (`scanProject(…, { labels: true })`) đều đọc.
   */
  readonly labels?: Readonly<Record<string, readonly string[]>>;
}
