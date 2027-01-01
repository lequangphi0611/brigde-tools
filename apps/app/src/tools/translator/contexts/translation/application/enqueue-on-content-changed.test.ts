import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { GitHubCommentSnapshot, GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { trackedProjectId } from "../../tracking/domain/issue.ts";
import { PollCycle, type PollProjectConfig } from "../../tracking/application/poll-cycle.ts";
import { SqliteTrackingRepository } from "../../tracking/infrastructure/sqlite-tracking-repository.ts";
import { SqliteTranslationJobRepository } from "../infrastructure/sqlite-translation-job-repository.ts";
import { TrackingIssueContentReader } from "../infrastructure/tracking-issue-content-reader.ts";
import { EnqueueOnContentChanged } from "./enqueue-on-content-changed.ts";

const t = (hm: string) => `2026-11-20T${hm}:00Z`;
const cm = (nodeId: string, hm: string): GitHubCommentSnapshot => ({ nodeId, author: "u", body: `text ${nodeId}`, createdAt: t(hm), updatedAt: t(hm) });
const issue = (nodeId: string, hm: string, over: Partial<GitHubIssueSnapshot> = {}): GitHubIssueSnapshot => ({
  nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: [], updatedAt: t(hm), comments: [], ...over,
});

class Env {
  db: Database = openAppStorage({ path: ":memory:" });
  github = new FakeGitHub();
  clock = new ControllableClock();
  bus = new InProcessEventBus();
  tracking = new SqliteTrackingRepository(this.db);
  jobs = new SqliteTranslationJobRepository(this.db);
  project: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };
  constructor() {
    this.bus.subscribe("ContentChanged", new EnqueueOnContentChanged(this.jobs, new TrackingIssueContentReader(this.tracking)).handle);
  }
  board(...issues: GitHubIssueSnapshot[]) {
    this.github.seedIssues(issues);
  }
  async poll() {
    this.tracking.ensureProject({ id: trackedProjectId(this.project), owner: this.project.owner, ownerType: this.project.ownerType, number: this.project.number });
    return new PollCycle({
      github: this.github, repository: this.tracking, unitOfWork: new SqliteUnitOfWork(this.db), publisher: this.bus,
      clock: this.clock, project: this.project, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
    }).run();
  }
}

let env: Env;
beforeEach(() => {
  env = new Env();
});
/** Lấy mốc với các issue cho trước (chỉ có mốc, chưa có job). */
async function baseline(...issues: GitHubIssueSnapshot[]) {
  env.board(...issues);
  expect((await env.poll()).status).toBe("BASELINE");
}

describe("AC-1 issue mới tạo một job", () => {
  it("một job queued, attempts 0, priority 1, 3 mục new_issue; dữ liệu Tracking cùng commit", async () => {
    await baseline(issue("A", "09:00"));
    env.clock.set("2026-11-20T12:00:00Z");
    env.board(issue("A", "09:00"), issue("N", "10:00", { comments: [cm("c1", "09:30")] }));
    expect((await env.poll()).status).toBe("OK");
    const jobs = env.jobs.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ issueId: "N", status: "queued", attempts: 0, priority: 1, nextAttemptAt: null, createdAt: "2026-11-20T12:00:00.000Z" });
    expect(jobs[0]!.items).toEqual([
      { contentId: "title:N", reason: "new_issue" },
      { contentId: "body:N", reason: "new_issue" },
      { contentId: "comment:c1", reason: "new_issue" },
    ]);
    expect(env.tracking.getIssue("N")).toMatchObject({ contentsLoaded: true });
    expect(env.jobs.counts()).toEqual({ queued: 1, running: 0, failed: 0 });
  });
});

describe("AC-2 gộp thay đổi của cùng issue vào job đang chờ", () => {
  it("một job duy nhất, mục theo thứ tự, created_at không đổi, reason không bị hạ", async () => {
    await baseline(issue("Z", "08:00"));
    env.clock.set("2026-11-20T12:00:00Z");
    env.board(issue("Z", "08:00"), issue("A", "10:00", { comments: [cm("c1", "09:30")] }));
    await env.poll();
    const created = env.jobs.list()[0]!;

    env.clock.set("2026-11-20T12:10:00Z");
    env.board(issue("Z", "08:00"), issue("A", "11:00", { comments: [cm("c1", "09:30"), cm("c2", "11:00")], body: "body mới" }));
    await env.poll();
    const jobs = env.jobs.list();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: created.id, createdAt: created.createdAt, updatedAt: "2026-11-20T12:10:00.000Z", status: "queued" });
    // body:A đã là new_issue nên edited không làm yếu đi.
    expect(jobs[0]!.items).toEqual([
      { contentId: "title:A", reason: "new_issue" },
      { contentId: "body:A", reason: "new_issue" },
      { contentId: "comment:c1", reason: "new_issue" },
      { contentId: "comment:c2", reason: "new_comment" },
    ]);
  });

  it("job chỉ edited rồi có comment mới: priority 0 → 1", async () => {
    await baseline(issue("Z", "08:00"));
    env.board(issue("Z", "08:00"), issue("A", "10:00"));
    await env.poll();
    env.jobs.complete(env.jobs.claimNext("2026-11-20T12:00:00.000Z")!.id, []);
    env.board(issue("Z", "08:00"), issue("A", "10:30", { body: "body mới" }));
    await env.poll();
    expect(env.jobs.list()[0]).toMatchObject({ priority: 0, items: [{ contentId: "body:A", reason: "edited" }] });
    env.board(issue("Z", "08:00"), issue("A", "11:00", { body: "body mới", comments: [cm("c2", "11:00")] }));
    await env.poll();
    expect(env.jobs.list()).toHaveLength(1);
    expect(env.jobs.list()[0]).toMatchObject({ priority: 1 });
  });
});

describe("AC-4 event bị rollback thì không có job", () => {
  it("N1 rollback cùng dữ liệu Tracking, N2 có job; chu kỳ sau tạo đúng một job cho N1", async () => {
    await baseline(issue("N0", "08:00"));
    let broken = true;
    env.bus.subscribe("ContentChanged", (e) => {
      if (broken && e.issueId === "N1") throw new Error("handler khác lỗi");
    });
    env.board(issue("N0", "08:00"), issue("N1", "09:00"), issue("N2", "10:00"));
    expect((await env.poll()).status).toBe("PARTIAL");
    expect(env.jobs.list().map((j) => j.issueId)).toEqual(["N2"]);
    expect(env.tracking.getIssue("N1")).toBeUndefined();

    broken = false;
    expect((await env.poll()).status).toBe("OK");
    expect(env.jobs.list().map((j) => j.issueId).sort()).toEqual(["N1", "N2"]);
    expect(env.jobs.list().filter((j) => j.issueId === "N1")).toHaveLength(1);
  });
});

describe("AC-6 (phần tạo job) job running của issue không bị sửa", () => {
  it("comment mới khi J1 đang running tạo J2 queued riêng, J1 giữ nguyên mục", async () => {
    await baseline(issue("Z", "08:00"));
    env.board(issue("Z", "08:00"), issue("A", "10:00"));
    await env.poll();
    const j1 = env.jobs.claimNext("2026-11-20T12:00:00.000Z")!;

    env.board(issue("Z", "08:00"), issue("A", "11:00", { comments: [cm("c9", "11:00")] }));
    await env.poll();
    const jobs = env.jobs.list();
    expect(jobs).toHaveLength(2);
    expect(env.jobs.get(j1.id)).toMatchObject({ status: "running" });
    expect(env.jobs.get(j1.id)!.items.map((i) => i.contentId)).toEqual(["title:A", "body:A"]);
    const j2 = jobs.find((j) => j.id !== j1.id)!;
    expect(j2).toMatchObject({ status: "queued", issueId: "A" });
    expect(j2.items).toEqual([{ contentId: "comment:c9", reason: "new_comment" }]);
    // Chưa lấy được J2 khi J1 còn running.
    expect(env.jobs.claimNext("2026-11-20T12:01:00.000Z")).toBeUndefined();
  });
});

describe("231 AC-6 dịch bù bỏ qua nội dung đang có bản dịch đúng", () => {
  const AT = "2026-11-20T12:00:00.000Z";
  const publish = (reason: "catch_up" | "edited" | "new_comment", ...contentIds: string[]) => env.bus.publish([{ type: "ContentChanged", projectId: "org:fake/1", issueId: "A", contentIds, reason, occurredAt: AT }]);
  const translated = (contentId: string, sourceHash?: string) => ({ contentId, issueId: "A", sourceHash: sourceHash ?? env.tracking.listContents("A").find((c) => c.id === contentId)!.hash, text: "dịch", model: "m", translatedAt: AT });
  const items = () => env.jobs.list().flatMap((j) => j.items.map((i) => `${i.contentId} ${i.reason}`));

  beforeEach(async () => {
    await baseline(issue("Z", "08:00"));
    env.board(issue("Z", "08:00"), issue("A", "10:00", { comments: [cm("c1", "09:30")] }));
    await env.poll();
    env.jobs.complete(env.jobs.claimNext(AT)!.id, [translated("title:A"), translated("body:A", "chữ cũ")]);
  });

  it("chỉ xếp nội dung chưa dịch, hay dịch từ chữ cũ", () => {
    publish("catch_up", "title:A", "body:A", "comment:c1");
    expect(items()).toEqual(["body:A catch_up", "comment:c1 catch_up"]);
  });

  it("mọi nội dung đã có bản dịch đúng thì không tạo việc", () => {
    publish("catch_up", "title:A");
    expect(env.jobs.list()).toEqual([]);
  });

  it("lý do khác thì vẫn xếp như trước", () => {
    publish("edited", "title:A");
    publish("new_comment", "title:A");
    expect(items()).toEqual(["title:A new_comment"]);
  });
});
