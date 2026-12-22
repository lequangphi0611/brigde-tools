import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { formatPollLine } from "./poll-line.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import {
  GitHubFailure,
  type GitHubCommentSnapshot,
  type GitHubIssueSnapshot,
  type IssueDetails,
  type ProjectScan,
} from "../../../shared/ports/github-gateway.port.ts";
import type { GitHubFixture, FixtureItem } from "../../../test-harness/github-fixture.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { PollCycle, type PollProjectConfig } from "./poll-cycle.ts";
import { AddProject } from "./add-project.ts";
import { RemoveProject } from "./remove-project.ts";
import type { PollReport, PollStats } from "./poll-report.ts";

const D = "2026-11-20";
const t = (hm: string) => `${D}T${hm}:00Z`;
const cm = (nodeId: string, hm: string, body = `text ${nodeId}`): GitHubCommentSnapshot => ({ nodeId, author: "u", body, createdAt: t(hm), updatedAt: t(hm) });
const issue = (nodeId: string, hm: string, over: Partial<GitHubIssueSnapshot> = {}): GitHubIssueSnapshot => ({
  nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: [], updatedAt: t(hm), comments: [], ...over,
});
type Item = { issue: GitHubIssueSnapshot; state?: "OPEN" | "CLOSED"; status?: string };

class Env {
  db: Database = openAppStorage({ path: ":memory:" });
  github = new FakeGitHub();
  clock = new ControllableClock();
  bus = new RecordingEventBus();
  repo = new SqliteTrackingRepository(this.db);
  project: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };
  extra: FixtureItem[] = [];
  scanCalls: Array<string | null> = [];
  detailCalls: string[][] = [];
  constructor() {
    const scan = this.github.scanProject.bind(this.github);
    this.github.scanProject = async (p, o) => {
      this.scanCalls.push(o.statusField);
      return scan(p, o);
    };
    const fetch = this.github.fetchIssueDetails.bind(this.github);
    this.github.fetchIssueDetails = async (ids) => {
      this.detailCalls.push([...ids]);
      return fetch(ids);
    };
  }
  board(items: Item[], statusOptions: string[] = ["Done", "完了"], statusField: GitHubFixture["statusField"] = null) {
    this.github.load({
      project: this.project,
      statusField: statusField ?? { name: "Status", kind: "single_select", options: statusOptions.map((name, i) => ({ name, optionId: `o${i}` })) },
      items: items.map((i) => ({ kind: "issue", issue: i.issue, ...(i.state ? { state: i.state } : {}), ...(i.status ? { status: i.status } : {}) })),
    });
  }
  cycle() {
    this.repo.ensureProject({ id: trackedProjectId(this.project), owner: this.project.owner, ownerType: this.project.ownerType, number: this.project.number });
    return new PollCycle({
      github: this.github, repository: this.repo, unitOfWork: new SqliteUnitOfWork(this.db), publisher: this.bus,
      clock: this.clock, project: this.project, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
    });
  }
  run(): Promise<PollReport> {
    return this.cycle().run();
  }
  get pid() {
    return trackedProjectId(this.project);
  }
  events() {
    return this.bus.published;
  }
  take() {
    const e = [...this.bus.published];
    this.bus.published.length = 0;
    return e;
  }
}
const stats = (r: PollReport): PollStats => {
  if (r.status === "FAIL") throw new Error("FAIL: " + JSON.stringify(r.cause));
  if (r.status === "SKIP") throw new Error("SKIP");
  return r.stats;
};
const types = (es: ReturnType<Env["take"]>) => es.map((e) => (e.type === "ContentChanged" ? `CC:${e.issueId}:${e.reason}:${e.contentIds.join(",")}` : e.type === "IssueDiscovered" ? `ID:${e.issueId}` : e.type));

let env: Env;
beforeEach(() => {
  env = new Env();
});

/** Lấy mốc với các issue cho trước, rồi dọn lịch sử gọi. */
async function baseline(items: Item[], statusOptions?: string[]) {
  env.board(items, statusOptions);
  const r = await env.run();
  expect(r.status).toBe("BASELINE");
  env.take();
  env.detailCalls.length = 0;
}
/** Lấy mốc rồi nạp nội dung đầy đủ của A bằng cách coi A là issue mới trong chu kỳ sau. */
async function withContent(a: GitHubIssueSnapshot, others: Item[] = []) {
  await baseline(others);
  env.board([{ issue: a }, ...others]);
  await env.run();
  env.take();
  env.detailCalls.length = 0;
}

describe("AC-1/2 lần đầu", () => {
  it("AC-1 chỉ lấy mốc", async () => {
    env.clock.set("2026-11-20T12:00:00Z");
    env.board([{ issue: issue("A", "10:00") }, { issue: issue("B", "11:00") }, { issue: issue("C", "09:00"), state: "CLOSED" }]);
    const r = await env.run();
    expect(r.status).toBe("BASELINE");
    expect(stats(r)).toMatchObject({ issues: 3, closed: 1 });
    expect(env.detailCalls).toEqual([]);
    expect(env.events()).toEqual([]);
    expect(env.repo.listIssues(env.pid).map((i) => [i.id, i.ghUpdatedAt, i.closed, i.contentsLoaded])).toEqual([
      ["A", t("10:00"), false, false], ["B", t("11:00"), false, false], ["C", t("09:00"), true, false],
    ]);
    expect(env.repo.lastSeen(env.pid)).toBe(t("11:00"));
    expect(env.repo.getProject(env.pid)?.baselinedAt).toBe("2026-11-20T12:00:00.000Z");
  });
  it("AC-2 board rỗng rồi issue thêm sau là mới", async () => {
    env.board([]);
    expect((await env.run()).status).toBe("BASELINE");
    expect(env.repo.getProject(env.pid)?.baselinedAt).not.toBeNull();
    env.board([{ issue: issue("A", "10:00") }]);
    const r = await env.run();
    expect(r.status).toBe("OK");
    expect(types(env.take())).toEqual(["ID:A", "CC:A:new_issue:title:A,body:A"]);
  });
});

describe("AC-3/4/5 issue mới và không đổi", () => {
  it("AC-3 issue mới với 2 comment", async () => {
    await baseline([]);
    const n = issue("N", "10:00", { comments: [cm("c1", "09:00"), cm("c2", "09:30")] });
    env.board([{ issue: n }]);
    const r = await env.run();
    expect(env.detailCalls).toEqual([["N"]]);
    const es = env.take();
    expect(types(es)).toEqual(["ID:N", "CC:N:new_issue:title:N,body:N,comment:c1,comment:c2"]);
    expect(JSON.stringify(es)).not.toContain("body N");
    expect(env.repo.listContents("N")).toHaveLength(4);
    expect(env.repo.getIssue("N")).toMatchObject({ contentsLoaded: true, repo: "o/r", closed: false });
    expect(stats(r)).toMatchObject({ newIssues: 1, details: 1 });
    expect(es[0]).toMatchObject({ occurredAt: "2026-12-01T03:00:00.000Z" });
  });
  it("AC-4 issue cũ mới vào board là issue mới", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    env.board([{ issue: issue("A", "10:00") }, { issue: issue("O", "00:00", { updatedAt: "2025-01-01T00:00:00Z" }) }]);
    await env.run();
    expect(types(env.take())[0]).toBe("ID:O");
  });
  it("AC-5 không đổi hoặc mốc lùi thì không lấy chi tiết", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    for (const hm of ["10:00", "09:00"]) {
      env.board([{ issue: issue("A", hm) }]);
      const r = await env.run();
      expect(stats(r).details).toBe(0);
    }
    expect(env.detailCalls).toEqual([]);
    expect(env.events()).toEqual([]);
    expect(env.repo.getIssue("A")?.ghUpdatedAt).toBe(t("10:00"));
  });
});

describe("AC-B14 issue không theo dõi (006b)", () => {
  it("refresh_silent: lưu comment mới, mốc tiến, contentsLoaded, không event", async () => {
    await withContent(issue("A", "10:00", { comments: [cm("c1", "09:00")] }));
    env.repo.setListening("A", false);
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c1", "09:00"), cm("c2", "10:30")] }) }]);
    const r = await env.run();
    expect(env.take()).toEqual([]);
    expect(env.repo.getIssue("A")).toMatchObject({ ghUpdatedAt: t("10:30"), contentsLoaded: true, listening: false });
    expect(env.repo.listContents("A").map((c) => c.id)).toContain("comment:c2");
    expect(stats(r)).toMatchObject({ details: 1, newIssues: 0 });
    await env.run();
    expect(env.detailCalls).toHaveLength(1);
  });
  it("issue chỉ có mốc + unlisten: lấy chi tiết, lưu im lặng", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    env.repo.setListening("A", false);
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c3", "10:30")] }) }]);
    await env.run();
    expect(env.take()).toEqual([]);
    expect(env.repo.getIssue("A")).toMatchObject({ contentsLoaded: true, listening: false });
  });
  it("theo dõi lại (listening null): comment mới tiếp theo lại phát ContentChanged", async () => {
    await withContent(issue("A", "10:00"));
    env.repo.setListening("A", false);
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c2", "10:30")] }) }]);
    await env.run();
    env.repo.setListening("A", null);
    env.board([{ issue: issue("A", "11:00", { comments: [cm("c2", "10:30"), cm("c3", "11:00")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c3"]);
    expect(env.repo.getIssue("A")?.listening).toBeUndefined();
  });
});

describe("AC-6…13 refresh", () => {
  it("AC-6 comment mới", async () => {
    await withContent(issue("A", "10:00", { comments: [cm("c1", "09:00")] }));
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c1", "09:00"), cm("c2", "10:30")] }) }]);
    const r = await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c2"]);
    expect(env.repo.getIssue("A")?.ghUpdatedAt).toBe(t("10:30"));
    expect(env.repo.listContents("A").map((c) => c.id)).toContain("comment:c2");
    expect(stats(r)).toMatchObject({ newComments: 1, newIssues: 0 });
  });
  it("AC-7 issue chỉ có mốc có comment mới", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c1", "09:00"), cm("c2", "10:00"), cm("c3", "10:30")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c3"]);
    expect(env.repo.listContents("A")).toHaveLength(5);
    expect(env.repo.getIssue("A")?.contentsLoaded).toBe(true);
  });
  it("AC-8 issue chỉ có mốc đổi không có comment mới", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    env.board([{ issue: issue("A", "10:30", { title: "sửa" }) }]);
    await env.run();
    expect(env.events()).toEqual([]);
    expect(env.repo.listContents("A")).toHaveLength(2);
    expect(env.repo.getIssue("A")?.ghUpdatedAt).toBe(t("10:30"));
  });
  it("AC-9 body bị sửa", async () => {
    await withContent(issue("A", "10:00"));
    env.board([{ issue: issue("A", "10:30", { body: "mới" }) }]);
    const r = await env.run();
    expect(types(env.take())).toEqual(["CC:A:edited:body:A"]);
    expect(env.repo.listContents("A").find((c) => c.id === "body:A")?.text).toBe("mới");
    expect(stats(r).edited).toBe(1);
  });
  it("AC-10 comment bị sửa", async () => {
    await withContent(issue("A", "10:00", { comments: [cm("c1", "09:00")] }));
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c1", "09:00", "đổi")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:edited:comment:c1"]);
  });
  it("AC-11 comment mới và body sửa: new_comment rồi edited", async () => {
    await withContent(issue("A", "10:00"));
    env.board([{ issue: issue("A", "10:30", { body: "mới", comments: [cm("c2", "10:20")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c2", "CC:A:edited:body:A"]);
  });
  it("AC-12 updatedAt đổi, nội dung không đổi, comment bị xoá", async () => {
    await withContent(issue("A", "10:00", { comments: [cm("c1", "09:00"), cm("c2", "09:30")] }));
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c1", "09:00")] }) }]);
    await env.run();
    expect(env.events()).toEqual([]);
    expect(env.repo.getIssue("A")?.ghUpdatedAt).toBe(t("10:30"));
    expect(env.repo.listContents("A").map((c) => c.id)).toContain("comment:c2");
  });
  it("AC-13 nội dung đặc biệt nguyên văn", async () => {
    await baseline([]);
    const text = "コード\r\n```js\r\nx\r\n```\r\n`a` [l](https://x) @user 😀  ";
    env.board([{ issue: issue("N", "10:00", { body: "", comments: [cm("c1", "09:00", text)] }) }]);
    await env.run();
    expect(types(env.take())[1]).toContain("body:N");
    expect(env.repo.listContents("N").find((c) => c.id === "body:N")?.text).toBe("");
    expect(env.repo.listContents("N").find((c) => c.id === "comment:c1")?.text).toBe(text);
    env.board([{ issue: issue("N", "10:10", { body: "", comments: [cm("c1", "09:00", text)] }) }]);
    await env.run();
    expect(env.events()).toEqual([]);
    env.board([{ issue: issue("N", "10:20", { body: "", comments: [cm("c1", "09:00", text + " ")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:N:edited:comment:c1"]);
  });
});

describe("AC-14…17 lỗi và missing", () => {
  it("AC-14 lỗi khi quét: không ghi gì, chu kỳ sau bình thường", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    const before = env.repo.getProject(env.pid);
    const rowsBefore = env.repo.listIssues(env.pid);
    const real = env.github.scanProject.bind(env.github);
    env.github.scanProject = async () => {
      throw new GitHubFailure("not_authenticated");
    };
    const r = await env.run();
    expect(r).toMatchObject({ status: "FAIL", cause: { type: "github", reason: "not_authenticated" } });
    expect(env.repo.getProject(env.pid)).toEqual(before);
    expect(env.repo.listIssues(env.pid)).toEqual(rowsBefore);
    expect(env.events()).toEqual([]);
    env.github.scanProject = real;
    env.board([{ issue: issue("A", "10:00") }, { issue: issue("N", "10:30") }]);
    await env.run();
    expect(types(env.take())[0]).toBe("ID:N");
  });
  it("AC-14 chưa lấy mốc: lỗi không lấy mốc, không ghi issue, thành công đầu tiên là BASELINE", async () => {
    env.github.scanProject = async () => {
      throw new GitHubFailure("timeout");
    };
    await env.run();
    expect(env.repo.getProject(env.pid)?.baselinedAt).toBeNull();
    expect(env.repo.listIssues(env.pid)).toEqual([]);
    env.github = new FakeGitHub();
    env.board([{ issue: issue("A", "10:00") }]);
    expect((await env.run()).status).toBe("BASELINE");
  });
  it("AC-15 lỗi khi lấy chi tiết: không lưu gì, kể cả mốc của issue đóng", async () => {
    await baseline([{ issue: issue("A", "10:00") }, { issue: issue("D", "10:00") }]);
    const real = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async () => {
      throw new GitHubFailure("timeout");
    };
    const board = [{ issue: issue("A", "10:30", { comments: [cm("c1", "10:30")] }) }, { issue: issue("D", "10:40"), state: "CLOSED" as const }, { issue: issue("N", "10:50") }];
    env.board(board);
    const r = await env.run();
    expect(r).toMatchObject({ status: "FAIL", cause: { reason: "timeout" } });
    expect(env.repo.getIssue("D")).toMatchObject({ ghUpdatedAt: t("10:00"), closed: false });
    expect(env.events()).toEqual([]);
    env.github.fetchIssueDetails = real;
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c1", "ID:N", "CC:N:new_issue:title:N,body:N"]);
  });
  it("AC-16 issue missing", async () => {
    await withContent(issue("A", "10:00"));
    env.github.fetchIssueDetails = async (ids): Promise<IssueDetails> => ({ issues: [], missing: [...ids] });
    env.board([{ issue: issue("A", "10:30", { body: "x" }) }, { issue: issue("N", "10:40") }]);
    const r = await env.run();
    expect(r.status).toBe("OK");
    expect(stats(r)).toMatchObject({ missing: 2, failed: 0 });
    expect(env.events()).toEqual([]);
    expect(env.repo.getIssue("A")?.ghUpdatedAt).toBe(t("10:00"));
    expect(env.repo.getIssue("N")).toBeUndefined();
  });
  it("AC-17 issue biến khỏi board rồi quay lại không phải issue mới", async () => {
    await withContent(issue("A", "10:00"));
    env.board([]);
    await env.run();
    expect(env.events()).toEqual([]);
    expect(env.repo.listContents("A")).toHaveLength(2);
    env.board([{ issue: issue("A", "11:00", { comments: [cm("c2", "10:30")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c2"]);
  });
});

describe("AC-18…23 issue đóng", () => {
  it("AC-18 đóng theo state có comment mới", async () => {
    await withContent(issue("A", "10:00"));
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c2", "10:30")] }), state: "CLOSED" }]);
    const r = await env.run();
    expect(env.detailCalls).toEqual([]);
    expect(env.events()).toEqual([]);
    expect(env.repo.getIssue("A")).toMatchObject({ closed: true, ghUpdatedAt: t("10:30"), contentsLoaded: true });
    expect(env.repo.listContents("A")).toHaveLength(2);
    expect(stats(r)).toMatchObject({ closedChanged: 1, newComments: 0 });
  });
  it("AC-19 đóng theo Status (NFKC, trim, hoa thường)", async () => {
    env.project = { ...env.project, closedStatuses: ["完了", " Done "] };
    await baseline([{ issue: issue("A", "10:00") }, { issue: issue("B", "10:00") }], ["done", "ｸﾛｰｽﾞ"]);
    env.board(
      [
        { issue: issue("A", "10:30", { comments: [cm("c", "10:30")] }), status: "done" },
        { issue: issue("B", "10:30", { comments: [cm("d", "10:30")] }), status: "ｸﾛｰｽﾞ" },
      ],
      ["done", "ｸﾛｰｽﾞ"],
    );
    await env.run();
    expect(env.scanCalls.at(-1)).toBe("Status");
    expect(env.detailCalls).toEqual([["B"]]);
    expect(types(env.take())).toEqual(["CC:B:new_comment:comment:d"]);
    expect(env.repo.getIssue("A")?.closed).toBe(true);
  });
  it("AC-20 issue mới vào board mà đã đóng", async () => {
    await baseline([]);
    env.board([{ issue: issue("N", "10:00"), state: "CLOSED" }]);
    const r = await env.run();
    expect(env.detailCalls).toEqual([]);
    expect(env.events()).toEqual([]);
    expect(env.repo.getIssue("N")).toMatchObject({ closed: true, contentsLoaded: false });
    expect(stats(r)).toMatchObject({ closedChanged: 1, newIssues: 0 });
  });
  it("AC-21 mở lại", async () => {
    await withContent(issue("A", "09:00"));
    env.board([{ issue: issue("A", "10:00", { comments: [cm("c2", "09:30")] }), state: "CLOSED" }]);
    await env.run();
    env.board([{ issue: issue("A", "11:00", { comments: [cm("c2", "09:30"), cm("c3", "11:00")] }) }]);
    await env.run();
    expect(types(env.take())).toEqual(["CC:A:new_comment:comment:c3"]);
    expect(env.repo.listContents("A").map((c) => c.id)).toContain("comment:c2");
    expect(env.repo.getIssue("A")?.closed).toBe(false);
    env.board([{ issue: issue("A", "11:30"), state: "CLOSED" }]);
    await env.run();
    env.detailCalls.length = 0;
    env.board([{ issue: issue("A", "11:30") }]);
    await env.run();
    expect(env.detailCalls).toEqual([]);
    expect(env.events()).toEqual([]);
    expect(env.repo.getIssue("A")?.closed).toBe(false);
  });
  it("AC-22 closedStatuses rỗng: scan với statusField null", async () => {
    await baseline([{ issue: issue("A", "10:00") }]);
    expect(env.scanCalls.at(-1)).toBeNull();
  });
  it("AC-23 field Status không dùng được", async () => {
    env.project = { ...env.project, closedStatuses: ["Done"] };
    env.github.load({ project: env.project, statusField: null, items: [{ kind: "issue", issue: issue("A", "10:00") }] });
    const r = await env.run();
    expect(r).toMatchObject({ status: "BASELINE", warn: "status_field_missing" });
    env.github.load({ project: env.project, statusField: { name: "Status", kind: "text", options: [] }, items: [{ kind: "issue", issue: issue("A", "10:00") }] });
    expect(await env.run()).toMatchObject({ warn: "status_field_not_single_select" });
    // chỉ state quyết định đóng: Status "Done" không làm đóng, state CLOSED thì đóng
    env.github.load({
      project: env.project,
      statusField: { name: "Status", kind: "text", options: [] },
      items: [{ kind: "issue", issue: issue("S", "10:00"), status: "Done" }, { kind: "issue", issue: issue("X", "10:00"), state: "CLOSED" }],
    });
    const r2 = await env.run();
    expect(stats(r2).closed).toBe(1);
    expect(env.repo.getIssue("X")?.closed).toBe(true);
    expect(env.repo.getIssue("S")?.closed).toBe(false);
  });
});

describe("AC-24/25", () => {
  it("AC-24 restart: PollCycle mới trên cùng DB", async () => {
    await withContent(issue("A", "10:00"));
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c2", "10:30")] }) }]);
    await env.run();
    env.take();
    const r = await env.cycle().run();
    expect(r.status).toBe("OK");
    expect(env.events()).toEqual([]);
  });
  it("AC-25 lỗi một issue không chặn issue khác", async () => {
    await baseline([]);
    env.board([{ issue: issue("N1", "10:00") }, { issue: issue("N2", "10:10") }]);
    env.bus.failWhen = (e) => "issueId" in e && e.issueId === "N1";
    const r = await env.run();
    expect(r.status).toBe("PARTIAL");
    expect(stats(r).failed).toBe(1);
    expect(env.repo.getIssue("N1")).toBeUndefined();
    expect(env.repo.listContents("N1")).toEqual([]);
    expect(types(env.take())).toEqual(["ID:N2", "CC:N2:new_issue:title:N2,body:N2"]);
    env.bus.failWhen = null;
    const r2 = await env.run();
    expect(r2.status).toBe("OK");
    expect(types(env.take())).toEqual(["ID:N1", "CC:N1:new_issue:title:N1,body:N1"]);
  });
  it("lỗi không phải GitHubFailure là FAIL internal", async () => {
    env.github.scanProject = async (): Promise<ProjectScan> => {
      throw new Error("boom");
    };
    expect(await env.run()).toMatchObject({ status: "FAIL", cause: { type: "internal" } });
  });
});

describe("chạy chồng (ADR-0011)", () => {
  it("hai run() song song trên cùng PollCycle chia sẻ một chu kỳ: mỗi event đúng một lần", async () => {
    await baseline([]);
    env.board([{ issue: issue("N", "10:00") }]);
    const cycle = env.cycle();
    const [a, b] = await Promise.all([cycle.run(), cycle.run()]);
    expect(a).toBe(b);
    expect(env.detailCalls).toHaveLength(1);
    expect(types(env.take())).toEqual(["ID:N", "CC:N:new_issue:title:N,body:N"]);
  });
  it("hai PollCycle riêng chạy song song trên cùng DB: transaction đọc lại và bỏ qua issue đã xử lý", async () => {
    await withContent(issue("A", "10:00"));
    env.board([{ issue: issue("A", "10:30", { comments: [cm("c2", "10:30")] }) }, { issue: issue("N", "10:40") }]);
    const [r1, r2] = await Promise.all([env.cycle().run(), env.cycle().run()]);
    expect([r1.status, r2.status]).toEqual(["OK", "OK"]);
    expect(types(env.take()).sort()).toEqual(["CC:A:new_comment:comment:c2", "CC:N:new_issue:title:N,body:N", "ID:N"]);
  });
});

describe("FAIL storage", () => {
  it("lỗi SQLite khi ghi lấy mốc là FAIL storage sqlite=<mã>, lỗi ngoài danh mục là internal", async () => {
    env.board([{ issue: issue("A", "10:00") }]);
    env.repo.saveIssue = () => {
      throw Object.assign(new Error("busy"), { errcode: 5 });
    };
    const r = await env.run();
    expect(r).toMatchObject({ status: "FAIL", cause: { type: "storage", sqliteCode: 5 } });
    expect(formatPollLine(r)).toMatch(/^\[poll\] FAIL storage sqlite=5$/);
    env.repo.saveIssue = () => {
      throw new Error("lạ");
    };
    expect(await env.run()).toMatchObject({ cause: { type: "internal" } });
  });
});

describe("AC-27 dòng log không lộ dữ liệu", () => {
  it("chạy chu kỳ thật với dữ liệu đặc trưng rồi kiểm dòng log", async () => {
    env.project = { owner: "acme-org", ownerType: "org", number: 4242, statusField: "社内ステータス", closedStatuses: ["機密完了"] };
    const secret = ["acme-org", "I_kwDOsecret", "機密タイトル", "社内ステータス", "機密完了", "4242"];
    const mk = (hm: string, extra: Partial<GitHubIssueSnapshot> = {}) => issue("I_kwDOsecret", hm, { title: "機密タイトル", ...extra });
    env.github.load({
      project: env.project,
      statusField: { name: "社内ステータス", kind: "single_select", options: [{ name: "機密完了", optionId: "o" }] },
      items: [{ kind: "issue", issue: mk("10:00"), status: "機密完了" }],
    });
    const lines = [formatPollLine(await env.run())];
    env.github.load({
      project: env.project,
      statusField: { name: "社内ステータス", kind: "single_select", options: [{ name: "機密完了", optionId: "o" }] },
      items: [{ kind: "issue", issue: mk("11:00", { comments: [cm("c9", "11:00")] }) }, { kind: "issue", issue: issue("I_kwDOnew", "11:00") }],
    });
    lines.push(formatPollLine(await env.run()));
    env.github.scanProject = async () => {
      throw new GitHubFailure("timeout", "acme-org");
    };
    lines.push(formatPollLine(await env.run()));
    for (const line of lines) for (const s of secret) expect(line).not.toContain(s);
    expect(lines.map((l) => l.split(" ")[1])).toEqual(["BASELINE", "OK", "FAIL"]);
  });
});

describe("AC-20: tên project", () => {
  const setTitle = (e: Env, title: unknown) => {
    e.github.fixture = { ...e.github.fixture, project: { ...e.github.fixture.project, title } as GitHubFixture["project"] };
  };

  it("lưu title ở chu kỳ lấy mốc và chu kỳ thường, đổi tên thì cập nhật, thiếu title giữ giá trị cũ, log không có tên", async () => {
    const e = new Env();
    e.board([{ issue: issue("A", "09") }]);
    setTitle(e, "開発ボード");
    const baseline = await e.run();
    expect(baseline.status).toBe("BASELINE");
    expect(e.repo.getProject(e.pid)?.title).toBe("開発ボード");

    setTitle(e, "新ボード");
    const ok = await e.run();
    expect(e.repo.getProject(e.pid)?.title).toBe("新ボード");
    expect(formatPollLine(ok)).not.toContain("新ボード");

    for (const bad of [undefined, 7]) {
      setTitle(e, bad);
      expect((await e.run()).status).toBe("OK");
      expect(e.repo.getProject(e.pid)?.title).toBe("新ボード");
    }
  });
});

describe("023 AC-3 chu kỳ poll ghi thẻ issue", () => {
  const spyCardWrites = () => {
    const writes: string[] = [];
    const save = env.repo.saveIssueCard.bind(env.repo);
    env.repo.saveIssueCard = (card) => {
      writes.push(card.issueId);
      save(card);
    };
    return writes;
  };

  it("BASELINE ghi thẻ cho mọi issue trong lần quét, không đụng hàng issue", async () => {
    env.board([{ issue: issue("E", "10:00", { number: 5, repo: "acme/web" }) }, { issue: issue("K", "09:00", { number: 6 }), state: "CLOSED" }]);
    expect((await env.run()).status).toBe("BASELINE");
    expect([...env.repo.listIssueCards(["E", "K"]).values()]).toEqual([
      { issueId: "E", repo: "acme/web", number: 5, url: "https://x/E", title: "title E", ghUpdatedAt: t("10:00") },
      { issueId: "K", repo: "o/r", number: 6, url: "https://x/K", title: "title K", ghUpdatedAt: t("09:00") },
    ]);
    expect(env.repo.getIssue("E")).toMatchObject({ contentsLoaded: false, repo: null, number: null, url: null, assignees: null, ghUpdatedAt: t("10:00") });
    expect(env.repo.listContents("E")).toEqual([]);
  });

  it("OK: thẻ cho E, A (đã tải), K (đóng); issue mới N mà fetchIssueDetails trả missing thì không có thẻ; không event; chạy lại không ghi", async () => {
    await withContent(issue("A", "10:00", { number: 12 }), [{ issue: issue("E", "08:00", { number: 5 }) }, { issue: issue("K", "07:00"), state: "CLOSED" }]);
    const aBefore = env.repo.getIssue("A");
    const eBefore = env.repo.getIssue("E");
    const contentsBefore = env.repo.listContents("A");
    env.board([{ issue: issue("A", "10:00", { number: 12 }) }, { issue: issue("E", "08:00", { number: 5 }) }, { issue: issue("K", "07:00"), state: "CLOSED" }, { issue: issue("N", "11:00") }]);
    const original = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async (ids) => {
      const r = await original(ids);
      return { issues: r.issues.filter((s) => s.nodeId !== "N"), missing: [...r.missing, "N"] };
    };
    const r = await env.run();
    expect(r.status).toBe("OK");
    expect([...env.repo.listIssueCards(["A", "E", "K", "N"]).keys()].sort()).toEqual(["A", "E", "K"]);
    expect(env.repo.getIssue("A")).toEqual(aBefore);
    expect(env.repo.getIssue("E")).toEqual(eBefore);
    expect(env.repo.listContents("A")).toEqual(contentsBefore);
    expect(env.repo.listContents("E")).toEqual([]);
    expect(env.take()).toEqual([]);

    const writes = spyCardWrites();
    await env.run();
    expect(writes).toEqual([]);
  });

  it("title của E đổi (updatedAt giữ nguyên) → chu kỳ sau thẻ có title mới, không event", async () => {
    await baseline([{ issue: issue("E", "08:00") }]);
    env.board([{ issue: issue("E", "08:00", { title: "題名 mới" }) }]);
    const writes = spyCardWrites();
    expect((await env.run()).status).toBe("OK");
    expect(writes).toEqual(["E"]);
    expect(env.repo.listIssueCards(["E"]).get("E")?.title).toBe("題名 mới");
    expect(env.take()).toEqual([]);
  });

  it("issue listening = false vẫn có thẻ và không đổi gì khác", async () => {
    await baseline([{ issue: issue("E", "08:00", { number: 5 }) }]);
    env.repo.setListening("E", false);
    const before = env.repo.getIssue("E");
    env.board([{ issue: issue("E", "08:00", { number: 5, title: "đổi tiêu đề" }) }]);
    expect((await env.run()).status).toBe("OK");
    expect(env.repo.listIssueCards(["E"]).get("E")).toMatchObject({ issueId: "E", number: 5, title: "đổi tiêu đề" });
    expect(env.repo.getIssue("E")).toEqual(before);
    expect(env.repo.getIssue("E")?.listening).toBe(false);
    expect(env.take()).toEqual([]);
  });

  it("read state không đổi trước/sau khi ghi thẻ", async () => {
    await withContent(issue("A", "10:00", { number: 12 }), [{ issue: issue("E", "08:00", { number: 5 }) }]);
    env.repo.setLastTranslatedAt("A", t("10:04"));
    env.repo.saveReadMark("user:1", "A", { readUpTo: null, unreadSince: t("10:05"), assignedAt: null });
    const ids = ["A", "E"];
    const before = env.repo.listReadStates("user:1", ids);
    env.board([{ issue: issue("A", "10:00", { number: 12, title: "A mới" }) }, { issue: issue("E", "08:00", { number: 5, title: "E mới" }) }]);
    expect((await env.run()).status).toBe("OK");
    expect(env.repo.listIssueCards(ids).get("E")?.title).toBe("E mới");
    expect(env.repo.listReadStates("user:1", ids)).toEqual(before);
    expect(env.repo.getReadMark("user:1", "A")).toEqual({ readUpTo: null, unreadSince: t("10:05"), assignedAt: null });
  });

  it("hai project cùng thấy một issue: một thẻ, chạy lại không ghi", async () => {
    env.board([{ issue: issue("E", "08:00", { number: 5 }) }]);
    expect((await env.run()).status).toBe("BASELINE");
    env.project = { ...env.project, number: 2 };
    env.board([{ issue: issue("E", "08:00", { number: 5 }) }]);
    expect((await env.run()).status).toBe("BASELINE");
    expect(env.repo.listIssueCards(["E"]).size).toBe(1);
    const writes = spyCardWrites();
    expect((await env.run()).status).toBe("OK");
    env.project = { ...env.project, number: 1 };
    env.board([{ issue: issue("E", "08:00", { number: 5 }) }]);
    expect((await env.run()).status).toBe("OK");
    expect(writes).toEqual([]);
    expect(env.repo.listIssueCards(["E"]).size).toBe(1);
  });

  it("chu kỳ FAIL (scanProject ném) không ghi thẻ", async () => {
    await baseline([{ issue: issue("E", "08:00") }]);
    env.board([{ issue: issue("E", "08:00", { title: "đổi" }) }]);
    env.github.scanProject = async () => {
      throw new GitHubFailure("network");
    };
    expect((await env.run()).status).toBe("FAIL");
    expect(env.repo.listIssueCards(["E"]).get("E")?.title).toBe("title E");
  });
});

describe("105 AC-7 tập assignee và IssueAssigneesChanged", () => {
  const changes = (es: ReturnType<Env["take"]>) =>
    es.flatMap((e) => (e.type === "IssueAssigneesChanged" ? [{ projectId: e.projectId, issueId: e.issueId, added: e.added, removed: e.removed, occurredAt: e.occurredAt }] : []));
  const sets = (ids: string[]) => Object.fromEntries([...env.repo.getAssigneeSets(ids)].map(([id, s]) => [id, s]));

  it("BASELINE ghi tập, không event; chu kỳ sau phát added, tải im lặng issue chỉ có mốc; bỏ assign, đóng, cắt, không đổi", async () => {
    env.clock.set("2026-11-20T12:00:00Z");
    env.board([{ issue: issue("I1", "10:00", { assignees: ["a"] }) }, { issue: issue("I2", "10:00") }]);
    expect((await env.run()).status).toBe("BASELINE");
    expect(changes(env.take())).toEqual([]);
    expect(sets(["I1", "I2"])).toEqual({ I1: { logins: ["a"], total: 1 }, I2: { logins: [], total: 0 } });

    // I1 được tải nội dung (mốc mới hơn), tập không đổi → không event.
    env.board([{ issue: issue("I1", "10:30", { assignees: ["a"], comments: [cm("c1", "10:30")] }) }, { issue: issue("I2", "10:00") }]);
    await env.run();
    expect(changes(env.take())).toEqual([]);
    expect(env.repo.getIssue("I1")?.contentsLoaded).toBe(true);
    env.detailCalls.length = 0;

    env.clock.set("2026-11-20T12:05:00Z");
    env.board([
      { issue: issue("I1", "10:30", { assignees: ["a", "B"], comments: [cm("c1", "10:30")] }) },
      { issue: issue("I2", "10:00", { assignees: ["c"] }) },
      { issue: issue("I3", "11:00", { assignees: ["d"] }) },
    ]);
    const r = await env.run();
    const es = env.take();
    const at = "2026-11-20T12:05:00.000Z";
    expect(changes(es)).toEqual([
      { projectId: env.pid, issueId: "I1", added: ["B"], removed: [], occurredAt: at },
      { projectId: env.pid, issueId: "I2", added: ["c"], removed: [], occurredAt: at },
    ]);
    expect(sets(["I1", "I2", "I3"])).toMatchObject({ I1: { logins: ["a", "B"] }, I2: { logins: ["c"] }, I3: { logins: ["d"] } });
    // I2 chỉ có mốc → refresh_silent; I1 đã tải → không lấy chi tiết; I3 mới → lấy chi tiết.
    expect(env.detailCalls.flat().sort()).toEqual(["I2", "I3"]);
    expect(env.repo.getIssue("I2")?.contentsLoaded).toBe(true);
    expect(env.repo.listContents("I2").map((c) => c.id).sort()).toEqual(["body:I2", "title:I2"]);
    expect(es.some((e) => e.type === "ContentChanged" && e.issueId === "I2")).toBe(false);
    expect(Object.keys(stats(r)).sort()).toEqual(["closed", "closedChanged", "details", "edited", "failed", "issues", "missing", "newComments", "newIssues", "pages", "skipped", "subIssuePages"]);

    env.board([
      { issue: issue("I1", "10:30", { assignees: [], comments: [cm("c1", "10:30")] }) },
      { issue: issue("I2", "10:00", { assignees: ["c", "e"] }), state: "CLOSED" },
      { issue: issue("I3", "11:00", { assignees: ["d"] }) },
    ]);
    await env.run();
    expect(changes(env.take()).map(({ issueId, added, removed }) => ({ issueId, added, removed }))).toEqual([
      { issueId: "I1", added: [], removed: ["a", "B"] },
      { issueId: "I2", added: [], removed: [] },
    ]);
    expect(sets(["I1", "I2"])).toMatchObject({ I1: { logins: [] }, I2: { logins: ["c", "e"] } });

    const many = Array.from({ length: 25 }, (_, i) => `u${i}`);
    env.board([
      { issue: issue("I1", "10:30", { assignees: [], comments: [cm("c1", "10:30")] }) },
      { issue: issue("I2", "10:00", { assignees: ["c", "e"] }), state: "CLOSED" },
      { issue: issue("I3", "11:00", { assignees: many }) },
    ]);
    await env.run();
    expect(changes(env.take()).map(({ issueId, added, removed }) => ({ issueId, added, removed }))).toEqual([{ issueId: "I3", added: [], removed: [] }]);
    expect(sets(["I3"]).I3).toMatchObject({ total: 25 });
    expect(sets(["I3"]).I3?.logins).toHaveLength(20);

    const before = env.db.raw.prepare("SELECT issue_id, observed_at FROM issue_assignee_set ORDER BY issue_id").all();
    env.clock.set("2026-11-20T13:00:00Z");
    await env.run();
    expect(changes(env.take())).toEqual([]);
    expect(env.db.raw.prepare("SELECT issue_id, observed_at FROM issue_assignee_set ORDER BY issue_id").all()).toEqual(before);
  });

  it("tải im lặng không thành (chi tiết missing): không lưu tập, không event; chu kỳ sau tải được thì phát", async () => {
    await baseline([{ issue: issue("I2", "10:00") }]);
    env.board([{ issue: issue("I2", "10:00", { assignees: ["c"] }) }]);
    const fetch = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async (ids) => {
      const d = await fetch(ids);
      return { issues: d.issues.filter((s) => s.nodeId !== "I2"), missing: [...d.missing, ...ids.filter((id) => id === "I2")] };
    };
    const r = await env.run();
    expect(stats(r)).toMatchObject({ missing: 1 });
    expect(changes(env.take())).toEqual([]);
    expect(sets(["I2"])).toEqual({ I2: { logins: [], total: 0 } });
    expect(env.repo.getIssue("I2")?.contentsLoaded).toBe(false);

    env.github.fetchIssueDetails = fetch;
    env.detailCalls.length = 0;
    await env.run();
    expect(changes(env.take()).map(({ issueId, added }) => ({ issueId, added }))).toEqual([{ issueId: "I2", added: ["c"] }]);
    expect(sets(["I2"])).toEqual({ I2: { logins: ["c"], total: 1 } });
    expect(env.repo.getIssue("I2")?.contentsLoaded).toBe(true);
  });

  it("tải im lặng không thành (transaction của issue lỗi): không lưu tập, không event; chu kỳ sau thử lại", async () => {
    await baseline([{ issue: issue("I2", "10:00") }]);
    env.board([{ issue: issue("I2", "10:00", { assignees: ["c"] }) }]);
    const upsert = env.repo.upsertContents.bind(env.repo);
    env.repo.upsertContents = () => {
      throw new Error("boom");
    };
    const r = await env.run();
    expect(r.status).toBe("PARTIAL");
    expect(changes(env.take())).toEqual([]);
    expect(sets(["I2"])).toEqual({ I2: { logins: [], total: 0 } });

    env.repo.upsertContents = upsert;
    expect((await env.run()).status).toBe("OK");
    expect(changes(env.take()).map(({ issueId, added }) => ({ issueId, added }))).toEqual([{ issueId: "I2", added: ["c"] }]);
    expect(env.repo.getIssue("I2")?.contentsLoaded).toBe(true);
  });

  it("đổi hoa thường hoặc thứ tự: không event, không lấy chi tiết", async () => {
    await baseline([{ issue: issue("I1", "10:00", { assignees: ["a", "B"] }) }]);
    env.board([{ issue: issue("I1", "10:00", { assignees: ["b", "A"] }) }]);
    await env.run();
    expect(changes(env.take())).toEqual([]);
    expect(env.detailCalls).toEqual([]);
  });
});

describe("120a AC-12 chu kỳ poll không ghi vào board vừa gỡ", () => {
  const P = "org:acme/2";
  function setupRemovable() {
    env.project = { owner: "acme", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [] };
    env.repo.insertProject({ id: P, ...env.project, source: "app", addedBy: { userId: 7, at: t("08:00") } });
    return new RemoveProject({
      repository: env.repo,
      audience: { audienceOf: () => new Map(), usernamesOf: () => new Map() },
      unitOfWork: new SqliteUnitOfWork(env.db),
      publisher: env.bus,
      clock: env.clock,
    });
  }
  /** `scanProject` chờ tới khi gọi `release()`. */
  function holdScan() {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const started = new Promise<void>((r) => (entered = r));
    const scan = env.github.scanProject.bind(env.github);
    env.github.scanProject = async (p, o) => {
      entered();
      await gate;
      return scan(p, o);
    };
    return { started, release };
  }
  const count = (table: string) => (env.db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  it("board đã lấy mốc: gỡ trong lúc chờ scanProject → SKIP, không issue/project_issue/thẻ, không event, không markPolled", async () => {
    const remove = setupRemovable();
    env.clock.set("2026-11-20T12:00:00Z");
    await baseline([{ issue: issue("A", "10:00") }]);
    const before = env.repo.getProject(P)!;
    env.board([{ issue: issue("A", "11:00", { comments: [cm("c1", "11:00")] }) }, { issue: issue("N", "11:00") }]);
    const hold = holdScan();
    const running = env.cycle().run();
    await hold.started;
    const seq = env.repo.getProject(P)!.seq;
    expect(remove.run(seq, { userId: 7, scope: { kind: "only", projectIds: new Set([P]) } })).toMatchObject({ kind: "removed", purged: 1 });
    env.take();
    hold.release();
    const report = await running;
    expect(report).toEqual({ status: "SKIP", reason: "removed", ms: 0 });
    expect(formatPollLine(report, seq)).toBe(`[poll] SKIP project=${seq} reason=removed`);
    expect([count("issue"), count("project_issue"), count("issue_card"), count("content")]).toEqual([0, 0, 0, 0]);
    expect(env.events()).toEqual([]);
    expect(env.repo.getProject(P)).toMatchObject({ lastPolledAt: null, lastPoll: null, baselinedAt: null, title: before.title });
  });

  it("board đã lấy mốc: gỡ rồi AddProject lại trong lúc chờ scanProject → SKIP (thêm lại sạch), không discover, không event, chưa lấy mốc", async () => {
    const remove = setupRemovable();
    env.clock.set("2026-11-20T12:00:00Z");
    await baseline([{ issue: issue("A", "10:00") }]);
    env.board([{ issue: issue("A", "11:00", { comments: [cm("c1", "11:00")] }) }, { issue: issue("N", "11:00") }]);
    const hold = holdScan();
    const running = env.cycle().run();
    await hold.started;
    const seq = env.repo.getProject(P)!.seq;
    expect(remove.run(seq, { userId: 7, scope: { kind: "only", projectIds: new Set([P]) } })).toMatchObject({ kind: "removed", purged: 1 });
    const add = new AddProject({
      repository: env.repo, unitOfWork: new SqliteUnitOfWork(env.db), ghHost: "ghes.example", owners: { list: () => [], replace: () => undefined }, publisher: env.bus, clock: env.clock,
    });
    expect(add.run({ url: "https://ghes.example/orgs/acme/projects/2", statusField: "Status", closedStatuses: [] }, { userId: 1, scope: { kind: "all" } })).toEqual({
      kind: "added", seq, reactivated: true,
    });
    env.take();
    hold.release();
    const report = await running;
    expect(report).toEqual({ status: "SKIP", reason: "removed", ms: 0 });
    expect([count("issue"), count("project_issue"), count("issue_card"), count("content")]).toEqual([0, 0, 0, 0]);
    expect(env.events()).toEqual([]);
    expect(env.repo.getProject(P)).toMatchObject({ removedAt: null, baselinedAt: null, lastPolledAt: null, lastPoll: null });
  });

  it("board chưa lấy mốc: gỡ trong lúc chờ → SKIP, không lấy mốc, không ghi gì", async () => {
    const remove = setupRemovable();
    env.board([{ issue: issue("A", "10:00") }]);
    const hold = holdScan();
    const running = env.cycle().run();
    await hold.started;
    expect(remove.run(env.repo.getProject(P)!.seq, { userId: 1, scope: { kind: "all" } })).toMatchObject({ kind: "removed" });
    env.take();
    hold.release();
    expect(await running).toMatchObject({ status: "SKIP" });
    expect([count("issue"), count("project_issue"), count("issue_card")]).toEqual([0, 0, 0]);
    expect(env.repo.getProject(P)).toMatchObject({ baselinedAt: null, lastPolledAt: null, title: null });
    expect(env.events()).toEqual([]);
  });
});

describe("054a quan hệ cha/con + Status trên board ở chu kỳ poll", () => {
  /** Board với quan hệ: `subIssues` là `GitHubFixture.subIssues` (thứ tự GitHub). */
  function boardWith(items: Item[], subIssues: Record<string, string[]>) {
    env.board(items, ["Todo", "Doing", "Done"]);
    env.github.fixture = { ...env.github.fixture, subIssues };
  }
  /** Đếm lời gọi ghi quan hệ và `project_issue` (AC-10: quét lại không đổi → không câu ghi nào). */
  function spyWrites() {
    const calls = { relations: [] as string[], projectIssue: [] as string[] };
    const saveRelations = env.repo.saveRelations.bind(env.repo);
    env.repo.saveRelations = (id, r) => {
      calls.relations.push(id);
      saveRelations(id, r);
    };
    const saveProjectIssue = env.repo.saveProjectIssue.bind(env.repo);
    env.repo.saveProjectIssue = (row) => {
      calls.projectIssue.push(row.issueId);
      saveProjectIssue(row);
    };
    return calls;
  }
  const relOf = (id: string) => env.repo.getRelations([id]).get(id);
  const statusOn = (id: string) => env.repo.listBoardsOf([id]).find((b) => b.projectId === env.pid)?.status;
  const items = (): Item[] => [
    { issue: issue("A", "10:00", { number: 1 }), status: "Todo" },
    { issue: issue("B", "10:00", { number: 2 }), status: "Doing" },
    { issue: issue("C", "10:00", { number: 3 }), state: "CLOSED" },
  ];

  beforeEach(() => {
    env.project = { ...env.project, closedStatuses: ["Done"] };
  });

  it("AC-11 lấy mốc ghi quan hệ (con có null, con trỏ cha) và Status từng board, không event; subPages vào stats", async () => {
    boardWith(items(), { A: ["C", "B", "GONE"] });
    const r = await env.run();
    expect(r.status).toBe("BASELINE");
    expect(stats(r).subIssuePages).toBe(0);
    expect(env.events()).toEqual([]);
    expect(relOf("A")).toMatchObject({ parent: null, subIssues: { total: 3, nodes: [{ nodeId: "C", state: "CLOSED" }, { nodeId: "B", title: "title B" }, null] } });
    expect(relOf("B")).toEqual({ parent: expect.objectContaining({ nodeId: "A", number: 1 }), subIssues: { total: 0, nodes: [] } });
    expect([statusOn("A"), statusOn("B"), statusOn("C")]).toEqual(["Todo", "Doing", null]);
  });

  it("board không có cột đóng (closedStatuses rỗng) → không đọc field, Status null", async () => {
    env.project = { ...env.project, closedStatuses: [] };
    boardWith(items(), {});
    await env.run();
    expect(statusOn("B")).toBeNull();
  });

  it("AC-10 quét lại không đổi → không ghi quan hệ, không ghi project_issue; đổi một trường → thay đúng issue đó", async () => {
    boardWith(items(), { A: ["C", "B"] });
    await env.run();
    const calls = spyWrites();
    expect((await env.run()).status).toBe("OK");
    expect(calls).toEqual({ relations: [], projectIssue: [] });

    boardWith(items(), { A: ["B", "C"] });
    await env.run();
    expect(calls.relations).toEqual(["A"]);
    expect(relOf("A")?.subIssues.nodes.map((n) => n?.nodeId)).toEqual(["B", "C"]);
    expect(calls.projectIssue).toEqual([]);

    calls.relations.length = 0;
    // Title con đổi (thẻ của B đổi) → cha A thay; B và C không đổi quan hệ.
    boardWith(items().map((i) => (i.issue.nodeId === "B" ? { ...i, issue: { ...i.issue, title: "新しい B" } } : i)), { A: ["B", "C"] });
    await env.run();
    expect(calls.relations).toEqual(["A"]);
  });

  it("Status đổi trên board → chu kỳ thường ghi project_issue.status của issue đó, không event", async () => {
    boardWith(items(), {});
    await env.run();
    env.take();
    const calls = spyWrites();
    boardWith(items().map((i) => (i.issue.nodeId === "B" ? { ...i, status: "Todo" } : i)), {});
    expect((await env.run()).status).toBe("OK");
    expect(statusOn("B")).toBe("Todo");
    expect(calls.projectIssue).toEqual(["B"]);
    expect(env.events()).toEqual([]);
  });

  it("AC-9 lần quét lỗi → FAIL, quan hệ đã lưu không đổi; vòng sau OK thì ghi", async () => {
    boardWith(items(), { A: ["C"] });
    await env.run();
    boardWith(items(), { A: ["B"] });
    env.github.failNext(1, "bad_output");
    const r = await env.run();
    expect(r).toMatchObject({ status: "FAIL", cause: { type: "github", reason: "bad_output" } });
    expect(relOf("A")?.subIssues.nodes.map((n) => n?.nodeId)).toEqual(["C"]);
    expect((await env.run()).status).toBe("OK");
    expect(relOf("A")?.subIssues.nodes.map((n) => n?.nodeId)).toEqual(["B"]);
  });

  it("issue chưa có hàng (thiếu chi tiết khi phát hiện) không ghi quan hệ; cha > 50 con → subPages", async () => {
    boardWith([{ issue: issue("A", "10:00") }], {});
    await env.run();
    const kids = Array.from({ length: 120 }, (_, i) => `K${i}`);
    env.board([{ issue: issue("A", "10:00") }, { issue: issue("N", "11:00") }], ["Todo"]);
    env.github.fixture = { ...env.github.fixture, subIssues: { A: kids, N: ["A"] }, extraIssues: kids.map((k) => issue(k, "09:00")) };
    const fetch = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async (ids) => ({ ...(await fetch(ids.filter((id) => id !== "N"))), missing: ["N"] });
    const r = await env.run();
    expect(stats(r)).toMatchObject({ subIssuePages: 2, missing: 1 });
    expect(relOf("A")?.subIssues.total).toBe(120);
    expect(relOf("A")?.parent).toMatchObject({ nodeId: "N" });
    expect(relOf("N")).toBeUndefined();
    expect(formatPollLine(r)).toContain(" pages=1 subPages=2 ");
  });
});
