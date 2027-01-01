import {
  GitHubFailure,
  type GitHubFailureReason,
  type GitHubGateway,
  type GitHubIssueSnapshot,
  type IssueDetails,
  type IssueRef,
  type IssueState,
  type IssueStates,
  type ProjectDescription,
  type ProjectIssueStamp,
  type ProjectRef,
  type ProjectScan,
  type RelatedIssueRef,
  type ScanOptions,
  type ScanRelations,
} from "../shared/ports/github-gateway.port.ts";
import type { GitHubFixture } from "./github-fixture.ts";
import type { Notifier, Toast } from "../shared/ports/notifier.port.ts";

/** Số item mỗi trang quét, khớp `items(first: 100)` của adapter thật. */
export const SCAN_PAGE_SIZE = 100;

/** 054a: số con mỗi trang, khớp `subIssues(first: 50)` của adapter thật (để `subIssuePages` giống nhau). */
export const SUB_ISSUE_PAGE_SIZE = 50;

/** Login mặc định của `FakeGitHub.checkAccess` và fake-gh (op `Viewer`). */
export const FAKE_GH_LOGIN = "fake-user";

/** Khoá project của harness: `<ownerType>:<owner>/<number>` (trùng `trackedProjectId`). */
const projectKey = (p: ProjectRef): string => `${p.ownerType}:${p.owner}/${p.number}`;

/** Board mặc định của harness (`seedIssues`, `fixture`): project `org:fake/1`. */
const DEFAULT_PROJECT_KEY = "org:fake/1";

/** Issue nạp cho board (`seedIssues` / `seedBoard`). */
export type SeedBoardIssue = Omit<GitHubIssueSnapshot, "comments"> & {
  comments?: GitHubIssueSnapshot["comments"];
  state?: "OPEN" | "CLOSED";
  status?: string;
  /** `false`: issue tồn tại trên GitHub nhưng không nằm trên board (vào `extraIssues`; `state` vào `extraIssueStates`). */
  onBoard?: boolean;
  /** 054a: node id con theo thứ tự GitHub (`GitHubFixture.subIssues[nodeId]`); nạp lại board thì thay. */
  subIssues?: readonly string[];
  /** 135: tên label theo thứ tự GitHub (`GitHubFixture.labels[nodeId]`); vắng = không label; nạp lại board thì thay. */
  labels?: readonly string[];
};

export class FakeGitHub implements GitHubGateway {
  /** Board mặc định (`org:fake/1`; với project lạ ngoài `fake` cũng đọc board này, cho test đơn lẻ). */
  fixture: GitHubFixture = emptyFixture();
  /** 013a: board riêng của các project khác (`seedBoard`); project `fake/N` chưa nạp là board rỗng. */
  private readonly boards = new Map<string, GitHubFixture>();
  private failures: { remaining: number; reason: GitHubFailureReason } | null = null;
  /** 104 (D-4): login do harness nạp (`setUsers`); mặc định rỗng: không biết login nào, kể cả `fake-user`. */
  private users: readonly string[] = [];
  /** 104 (D-4): công tắc lỗi riêng của `findUser` (không dùng chung `failNext`). */
  private userLookupFailures: { remaining: number; reason: GitHubFailureReason } | null = null;
  /** 104 (D-4): số lần gọi `findUser` (mọi login, mọi kết quả, kể cả lần bị làm lỗi) từ lần `reset` gần nhất. */
  userLookups = 0;

  /** Harness (011): `count` lần gọi kế tiếp (bất kỳ method) ném `GitHubFailure(reason)`; `count = 0` huỷ. */
  failNext(count: number, reason: GitHubFailureReason): void {
    this.failures = count > 0 ? { remaining: count, reason } : null;
  }

  private maybeFail(): void {
    if (!this.failures) return;
    const { reason } = this.failures;
    if (--this.failures.remaining <= 0) this.failures = null;
    throw new GitHubFailure(reason);
  }

  /** Harness (104): thay toàn bộ tập login mà `findUser` biết (cộng với `fixture.users` nếu fixture có). */
  setUsers(logins: readonly string[]): void {
    this.users = [...logins];
  }

  /** Harness (104): `count` lần gọi `findUser` kế tiếp ném `GitHubFailure(reason)`; `count = 0` huỷ. Không đụng `failNext`. */
  failNextUserLookup(count: number, reason: GitHubFailureReason): void {
    this.userLookupFailures = count > 0 ? { remaining: count, reason } : null;
  }

  load(fixture: GitHubFixture): void {
    this.fixture = fixture;
  }

  /** Harness e2e: nạp board của project mặc định `org:fake/1`, chỉ có Issue OPEN và không Status trừ khi issue nêu `status`. */
  seedIssues(issues: ReadonlyArray<SeedBoardIssue>): void {
    this.fixture = boardFixture({ owner: "fake", ownerType: "org", number: 1 }, "Fake Project", issues, null);
  }

  /**
   * Harness e2e (013a): nạp board riêng của một project. `statusOptions` đặt field "Status" (single select); bỏ qua thì
   * giữ field đã nạp trước đó của chính project này. Project `org:fake/1` ghi vào `fixture` (cùng board với `seedIssues`).
   */
  seedBoard(project: ProjectRef, board: { title: string; issues: ReadonlyArray<SeedBoardIssue>; statusOptions?: readonly string[] }): void {
    const key = projectKey(project);
    const previous = key === DEFAULT_PROJECT_KEY ? this.fixture : this.boards.get(key);
    const statusField: GitHubFixture["statusField"] = board.statusOptions
      ? { name: "Status", kind: "single_select", options: board.statusOptions.map((name, i) => ({ name, optionId: `opt_${i}` })) }
      : (previous?.statusField ?? null);
    const fixture = boardFixture(project, board.title, board.issues, statusField);
    if (key === DEFAULT_PROJECT_KEY) this.fixture = fixture;
    else this.boards.set(key, fixture);
  }

  private boardFor(project: ProjectRef): GitHubFixture {
    const key = projectKey(project);
    const own = this.boards.get(key);
    if (own) return own;
    if (key !== DEFAULT_PROJECT_KEY && project.owner === "fake" && project.ownerType === "org") return emptyBoard(project);
    return this.fixture;
  }

  private allBoards(): GitHubFixture[] {
    return [this.fixture, ...this.boards.values()];
  }

  reset(): void {
    this.fixture = emptyFixture();
    this.boards.clear();
    this.failures = null;
    this.users = [];
    this.userLookupFailures = null;
    this.userLookups = 0;
  }

  /**
   * 104 (D-4): login trong `fixture.users` hoặc tập do harness nạp; so không phân biệt hoa thường, trả login như đã nạp.
   * KHÔNG chịu `failNext` (lần tra lười của chuông không được tiêu lỗi cài cho poller); có công tắc riêng `failNextUserLookup`.
   */
  async findUser(login: string): Promise<{ login: string } | null> {
    this.userLookups++;
    if (this.userLookupFailures) {
      const { reason } = this.userLookupFailures;
      if (--this.userLookupFailures.remaining <= 0) this.userLookupFailures = null;
      throw new GitHubFailure(reason);
    }
    const key = login.toLowerCase();
    const found = [...(this.fixture.users ?? []), ...this.users].find((u) => u.toLowerCase() === key);
    return found === undefined ? null : { login: found };
  }

  /** 009: tài khoản `fake-user`; chịu `failNext` như các method khác. */
  async checkAccess(): Promise<{ login: string }> {
    this.maybeFail();
    return { login: FAKE_GH_LOGIN };
  }

  async scanProject(project: ProjectRef, options: ScanOptions): Promise<ProjectScan> {
    this.maybeFail();
    const board = this.boardFor(project);
    const { items, statusField } = board;
    let mode: ProjectScan["statusField"] = "not_requested";
    if (options.statusField !== null) {
      if (!statusField || statusField.name !== options.statusField) mode = "missing";
      else mode = statusField.kind === "single_select" ? "found" : "not_single_select";
    }
    const skipped = { pullRequest: 0, draftIssue: 0, inaccessible: 0 };
    const seen = new Set<string>();
    const issues: ProjectIssueStamp[] = [];
    const relations = options.relations ? this.relationIndex() : null;
    for (const item of items) {
      if (item.kind === "pullRequest") skipped.pullRequest++;
      else if (item.kind === "draftIssue") skipped.draftIssue++;
      else if (item.kind === "inaccessible") skipped.inaccessible++;
      else if (!seen.has(item.issue.nodeId)) {
        seen.add(item.issue.nodeId);
        const option = mode === "found" && item.status !== undefined ? statusField?.options.find((o) => o.name === item.status) : undefined;
        issues.push({
          nodeId: item.issue.nodeId,
          updatedAt: item.issue.updatedAt,
          state: item.state ?? "OPEN",
          repo: item.issue.repo,
          number: item.issue.number,
          url: item.issue.url,
          title: item.issue.title,
          status: option ? { name: option.name, optionId: option.optionId } : null,
          // 105: như GitHub `assignees(first: 20) { totalCount nodes { login } }`; không yêu cầu → null.
          assignees: options.assignees ? { logins: item.issue.assignees.slice(0, 20), total: item.issue.assignees.length } : null,
          relations: relations ? relations.of(item.issue.nodeId) : null,
          // 135: như GitHub `labels(first: 20) { totalCount nodes { name } }` (`GitHubFixture.labels`, như `fake-gh.mjs`); không yêu cầu → vắng.
          ...(options.labels === true ? { labels: labelsOf(board.labels?.[item.issue.nodeId] ?? []) } : {}),
        });
      }
    }
    const subIssuePages = issues.reduce((n, i) => n + Math.max(0, Math.ceil((i.relations?.subIssues.nodes.length ?? 0) / SUB_ISSUE_PAGE_SIZE) - 1), 0);
    const rawTitle: unknown = board.project.title;
    return { title: typeof rawTitle === "string" ? rawTitle : null, issues, skipped, statusField: mode, pages: Math.max(1, Math.ceil(items.length / SCAN_PAGE_SIZE)), subIssuePages };
  }

  /**
   * 054a (D-3): bảng quan hệ dựng từ **mọi board đã nạp** (GitHub là một: con trên board khác vẫn đọc được). Con có trong `items`
   * (`state` của item) hoặc `extraIssues` (`extraIssueStates`, mặc định OPEN) → `RelatedIssueRef`; id không có → `null`. Cha = cha đầu
   * tiên (theo thứ tự board rồi thứ tự khoá) có chứa id, như `fake-gh.mjs`. Cùng một cha khai trên hai board: board đầu thắng.
   */
  private relationIndex(): { of(nodeId: string): ScanRelations } {
    const refs = new Map<string, RelatedIssueRef>();
    const children = new Map<string, readonly string[]>();
    for (const board of this.allBoards()) {
      for (const i of board.extraIssues ?? []) if (!refs.has(i.nodeId)) refs.set(i.nodeId, relatedRef(i, board.extraIssueStates?.[i.nodeId] ?? "OPEN"));
      for (const item of board.items) if (item.kind === "issue") refs.set(item.issue.nodeId, relatedRef(item.issue, item.state ?? "OPEN"));
      for (const [parent, kids] of Object.entries(board.subIssues ?? {})) if (!children.has(parent)) children.set(parent, kids);
    }
    const parentOf = new Map<string, string>();
    for (const [parent, kids] of children) for (const kid of kids) if (!parentOf.has(kid)) parentOf.set(kid, parent);
    const refOf = (id: string): RelatedIssueRef | null => refs.get(id) ?? null;
    return {
      of: (nodeId) => {
        const kids = children.get(nodeId) ?? [];
        const parent = parentOf.get(nodeId);
        return { parent: parent === undefined ? null : refOf(parent), subIssues: { total: kids.length, nodes: kids.map(refOf) } };
      },
    };
  }

  /**
   * 013b: project tồn tại ⇔ `org:fake/1`, board đã `seedBoard`, hoặc project của `fixture` đã `load`; còn lại `project_not_found`
   * (khác `scanProject`, vốn trả board rỗng cho `fake/N` chưa nạp). Mẫu tính từ 100 item đầu.
   */
  async describeProject(project: ProjectRef): Promise<ProjectDescription> {
    this.maybeFail();
    const key = projectKey(project);
    const board = this.boards.get(key) ?? (key === DEFAULT_PROJECT_KEY || key === projectKey(this.fixture.project) ? this.fixture : undefined);
    if (!board) throw new GitHubFailure("project_not_found");
    const rawTitle: unknown = board.project.title;
    const sampleItems = board.items.slice(0, SCAN_PAGE_SIZE);
    const perRepo = new Map<string, number>();
    let inaccessible = 0;
    for (const item of sampleItems) {
      if (item.kind === "inaccessible") inaccessible++;
      else if (item.kind === "issue") perRepo.set(item.issue.repo, (perRepo.get(item.issue.repo) ?? 0) + 1);
    }
    const field = board.statusField;
    return {
      title: typeof rawTitle === "string" ? rawTitle : null,
      singleSelectFields: field && field.kind === "single_select" ? [{ name: field.name, options: field.options.map((o) => ({ name: o.name })) }] : [],
      itemCount: board.items.length,
      sample: {
        items: sampleItems.length,
        repos: [...perRepo].map(([repo, issues]) => ({ repo, issues })).sort((a, b) => b.issues - a.issues || a.repo.localeCompare(b.repo)),
        inaccessible,
      },
    };
  }

  async fetchIssueByNumber(ref: IssueRef): Promise<GitHubIssueSnapshot | null> {
    this.maybeFail();
    const found = this.allBoards()
      .flatMap((b) => [...(b.extraIssues ?? []), ...b.items.flatMap((i) => (i.kind === "issue" ? [i.issue] : []))])
      .find(
      (i) => i.repo.toLowerCase() === ref.repo.toLowerCase() && i.number === ref.number,
    );
    return found ? { ...found, comments: [...found.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) } : null;
  }

  /** 230: trạng thái của item trên board, không thì `extraIssueStates` (mặc định OPEN), như `fake-gh.mjs`. */
  async fetchIssueStates(nodeIds: readonly string[]): Promise<IssueStates> {
    this.maybeFail();
    const known = new Map<string, IssueState>();
    for (const board of this.allBoards()) {
      for (const i of board.extraIssues ?? []) known.set(i.nodeId, { nodeId: i.nodeId, state: board.extraIssueStates?.[i.nodeId] ?? "OPEN", updatedAt: i.updatedAt });
      for (const item of board.items) if (item.kind === "issue") known.set(item.issue.nodeId, { nodeId: item.issue.nodeId, state: item.state ?? "OPEN", updatedAt: item.issue.updatedAt });
    }
    const ids = [...new Set(nodeIds)];
    return { issues: ids.flatMap((id) => known.get(id) ?? []), missing: ids.filter((id) => !known.has(id)) };
  }

  async fetchIssueDetails(nodeIds: readonly string[]): Promise<IssueDetails> {
    this.maybeFail();
    const known = new Map<string, GitHubIssueSnapshot>();
    for (const board of this.allBoards()) {
      for (const i of board.extraIssues ?? []) known.set(i.nodeId, i);
      for (const item of board.items) if (item.kind === "issue") known.set(item.issue.nodeId, item.issue);
    }
    const issues: GitHubIssueSnapshot[] = [];
    const missing: string[] = [];
    for (const id of new Set(nodeIds)) {
      const found = known.get(id);
      if (!found) missing.push(id);
      else issues.push({ ...found, comments: [...found.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) });
    }
    return { issues, missing };
  }
}

function relatedRef(i: Pick<GitHubIssueSnapshot, "nodeId" | "repo" | "number" | "url" | "title">, state: "OPEN" | "CLOSED"): RelatedIssueRef {
  return { nodeId: i.nodeId, repo: i.repo, number: i.number, url: i.url, title: i.title, state };
}

function emptyBoard(project: ProjectRef): GitHubFixture {
  return { project: { ...project, title: null }, statusField: null, items: [] };
}

function boardFixture(project: ProjectRef, title: string, issues: ReadonlyArray<SeedBoardIssue>, statusField: GitHubFixture["statusField"]): GitHubFixture {
  const items: GitHubFixture["items"][number][] = [];
  const extraIssues: GitHubIssueSnapshot[] = [];
  const extraIssueStates: Record<string, "OPEN" | "CLOSED"> = {};
  const subIssues: Record<string, readonly string[]> = {};
  const labels: Record<string, readonly string[]> = {};
  for (const { state, status, comments, onBoard, subIssues: kids, labels: names, ...i } of issues) {
    const issue = { ...i, comments: comments ?? [] };
    if (kids !== undefined) subIssues[i.nodeId] = [...kids];
    if (names !== undefined && names.length > 0) labels[i.nodeId] = [...names];
    if (onBoard === false) {
      extraIssues.push(issue);
      if (state !== undefined) extraIssueStates[i.nodeId] = state;
    } else
      items.push({
        kind: "issue" as const,
        issue,
        ...(state !== undefined ? { state } : {}),
        ...(status !== undefined ? { status } : {}),
      });
  }
  return {
    project: { ...project, title },
    statusField,
    items,
    ...(extraIssues.length > 0 ? { extraIssues } : {}),
    ...(Object.keys(extraIssueStates).length > 0 ? { extraIssueStates } : {}),
    ...(Object.keys(subIssues).length > 0 ? { subIssues } : {}),
    ...(Object.keys(labels).length > 0 ? { labels } : {}),
  };
}

/** 135: `ScanLabels` như GitHub trả với `labels(first: 20)`: 20 tên đầu, `total` = số label thật. */
function labelsOf(names: readonly string[]): { names: string[]; total: number } {
  return { names: names.slice(0, 20), total: names.length };
}

function emptyFixture(): GitHubFixture {
  return { project: { owner: "fake", ownerType: "org", number: 1, title: "Fake Project" }, statusField: null, items: [] };
}

export class RecordingNotifier implements Notifier {
  readonly sent: Toast[] = [];
  async notify(toast: Toast) {
    this.sent.push(toast);
  }
}
