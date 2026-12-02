import type { Clock } from "../shared/ports/clock.port.ts";
import {
  GitHubFailure,
  type GitHubFailureReason,
  type GitHubGateway,
  type GitHubIssueSnapshot,
  type IssueDetails,
  type IssueRef,
  type ProjectIssueStamp,
  type ProjectRef,
  type ProjectScan,
  type ScanOptions,
} from "../shared/ports/github-gateway.port.ts";
import type { GitHubFixture } from "./github-fixture.ts";
import type { Notifier, Toast } from "../shared/ports/notifier.port.ts";

/** Số item mỗi trang quét, khớp `items(first: 100)` của adapter thật. */
export const SCAN_PAGE_SIZE = 100;

/** Login mặc định của `FakeGitHub.checkAccess` và fake-gh (op `Viewer`). */
export const FAKE_GH_LOGIN = "fake-user";

export class FakeGitHub implements GitHubGateway {
  fixture: GitHubFixture = emptyFixture();
  private failures: { remaining: number; reason: GitHubFailureReason } | null = null;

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

  load(fixture: GitHubFixture): void {
    this.fixture = fixture;
  }

  /** Harness e2e: nạp issue (comment tuỳ chọn, mặc định []) thành board chỉ có Issue OPEN, không Status. */
  seedIssues(
    issues: ReadonlyArray<
      Omit<GitHubIssueSnapshot, "comments"> & {
        comments?: GitHubIssueSnapshot["comments"];
        state?: "OPEN" | "CLOSED";
        status?: string;
        /** `false`: issue tồn tại trên GitHub nhưng không nằm trên board (vào `extraIssues`). */
        onBoard?: boolean;
      }
    >,
  ): void {
    const items: GitHubFixture["items"][number][] = [];
    const extraIssues: GitHubIssueSnapshot[] = [];
    for (const { state, status, comments, onBoard, ...i } of issues) {
      const issue = { ...i, comments: comments ?? [] };
      if (onBoard === false) extraIssues.push(issue);
      else
        items.push({
          kind: "issue" as const,
          issue,
          ...(state !== undefined ? { state } : {}),
          ...(status !== undefined ? { status } : {}),
        });
    }
    this.fixture = { ...emptyFixture(), items, ...(extraIssues.length > 0 ? { extraIssues } : {}) };
  }

  reset(): void {
    this.fixture = emptyFixture();
    this.failures = null;
  }

  /** 009: tài khoản `fake-user`; chịu `failNext` như các method khác. */
  async checkAccess(): Promise<{ login: string }> {
    this.maybeFail();
    return { login: FAKE_GH_LOGIN };
  }

  async scanProject(_project: ProjectRef, options: ScanOptions): Promise<ProjectScan> {
    this.maybeFail();
    const { items, statusField } = this.fixture;
    let mode: ProjectScan["statusField"] = "not_requested";
    if (options.statusField !== null) {
      if (!statusField || statusField.name !== options.statusField) mode = "missing";
      else mode = statusField.kind === "single_select" ? "found" : "not_single_select";
    }
    const skipped = { pullRequest: 0, draftIssue: 0, inaccessible: 0 };
    const seen = new Set<string>();
    const issues: ProjectIssueStamp[] = [];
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
          status: option ? { name: option.name, optionId: option.optionId } : null,
        });
      }
    }
    const rawTitle: unknown = this.fixture.project.title;
    return { title: typeof rawTitle === "string" ? rawTitle : null, issues, skipped, statusField: mode, pages: Math.max(1, Math.ceil(items.length / SCAN_PAGE_SIZE)) };
  }

  async fetchIssueByNumber(ref: IssueRef): Promise<GitHubIssueSnapshot | null> {
    this.maybeFail();
    const found = [...(this.fixture.extraIssues ?? []), ...this.fixture.items.flatMap((i) => (i.kind === "issue" ? [i.issue] : []))].find(
      (i) => i.repo.toLowerCase() === ref.repo.toLowerCase() && i.number === ref.number,
    );
    return found ? { ...found, comments: [...found.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) } : null;
  }

  async fetchIssueDetails(nodeIds: readonly string[]): Promise<IssueDetails> {
    this.maybeFail();
    const known = new Map<string, GitHubIssueSnapshot>();
    for (const i of this.fixture.extraIssues ?? []) known.set(i.nodeId, i);
    for (const item of this.fixture.items) if (item.kind === "issue") known.set(item.issue.nodeId, item.issue);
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

function emptyFixture(): GitHubFixture {
  return { project: { owner: "fake", ownerType: "org", number: 1, title: "Fake Project" }, statusField: null, items: [] };
}

export class RecordingNotifier implements Notifier {
  readonly sent: Toast[] = [];
  async notify(toast: Toast) {
    this.sent.push(toast);
  }
}

export class ControllableClock implements Clock {
  static readonly INITIAL = "2026-12-01T03:00:00Z";
  private current = new Date(ControllableClock.INITIAL);
  now() {
    return new Date(this.current);
  }
  set(iso: string) {
    this.current = new Date(iso);
  }
  reset() {
    this.current = new Date(ControllableClock.INITIAL);
  }
}
