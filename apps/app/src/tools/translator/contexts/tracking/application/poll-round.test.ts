import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { GitHubFailure, type GitHubCommentSnapshot, type GitHubIssueSnapshot, type ProjectRef } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { SqliteConfiguredProjects } from "../infrastructure/sqlite-configured-projects.ts";
import { PollCycle, type PollProjectConfig } from "./poll-cycle.ts";
import { PollRound } from "./poll-round.ts";
import type { PollReport } from "./poll-report.ts";
import { SyncConfiguredProjects } from "./sync-configured-projects.ts";

const t = (hm: string) => `2026-11-20T${hm}:00Z`;
const cm = (nodeId: string, hm: string): GitHubCommentSnapshot => ({ nodeId, author: "u", body: `text ${nodeId}`, createdAt: t(hm), updatedAt: t(hm) });
const issue = (nodeId: string, hm: string, over: Partial<GitHubIssueSnapshot> = {}): GitHubIssueSnapshot => ({
  nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: [], updatedAt: t(hm), comments: [], ...over,
});
interface Item { issue: GitHubIssueSnapshot; state?: "OPEN" | "CLOSED"; status?: string }

const cfg = (n: number, closedStatuses: string[] = []): PollProjectConfig => ({ owner: "fake", ownerType: "org", number: n, statusField: "Status", closedStatuses });
const pid = (n: number) => `org:fake/${n}`;

class Env {
  db: Database = openAppStorage({ path: ":memory:" });
  github = new FakeGitHub();
  clock = new ControllableClock();
  bus = new RecordingEventBus();
  repo = new SqliteTrackingRepository(this.db);
  uow = new SqliteUnitOfWork(this.db);
  sync = new SyncConfiguredProjects({ repository: this.repo, unitOfWork: this.uow, clock: this.clock });
  configured = new SqliteConfiguredProjects(this.repo);
  scanOrder: number[] = [];
  scanning = 0;
  maxScanning = 0;
  failScan = new Set<number>();
  throwCycle = new Set<number>();
  constructor() {
    const scan = this.github.scanProject.bind(this.github);
    this.github.scanProject = async (p: ProjectRef, o) => {
      this.scanOrder.push(p.number);
      this.scanning++;
      this.maxScanning = Math.max(this.maxScanning, this.scanning);
      try {
        await Promise.resolve();
        if (this.failScan.has(p.number)) throw new GitHubFailure("project_not_found");
        return await scan(p, o);
      } finally {
        this.scanning--;
      }
    };
  }
  board(n: number, items: Item[], statusOptions = ["Done", "Doing"]) {
    this.github.seedBoard({ owner: "fake", ownerType: "org", number: n }, {
      title: `Board ${n}`,
      statusOptions,
      issues: items.map((i) => ({ ...i.issue, ...(i.state ? { state: i.state } : {}), ...(i.status ? { status: i.status } : {}) })),
    });
  }
  round() {
    return new PollRound({
      projects: this.configured,
      clock: this.clock,
      createCycle: (project) => {
        if (this.throwCycle.has(project.number)) return { run: async () => { throw new Error("boom"); } };
        return new PollCycle({
          github: this.github, repository: this.repo, unitOfWork: this.uow, publisher: this.bus, clock: this.clock,
          project, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
        });
      },
    });
  }
  run() {
    return this.round().run();
  }
  take() {
    const e = [...this.bus.published];
    this.bus.published.length = 0;
    return e;
  }
}
const kinds = (es: ReturnType<Env["take"]>) =>
  es.map((e) => (e.type === "ContentChanged" ? `CC:${e.issueId}:${e.reason}:${e.projectId}` : e.type === "IssueDiscovered" ? `ID:${e.issueId}:${e.projectId}` : e.type));
const statuses = (r: { projects: readonly { report: PollReport }[] }) => r.projects.map((p) => p.report.status);

let env: Env;
beforeEach(() => {
  env = new Env();
});

/** Hai project (hoặc `n`) đã lấy mốc với board cho trước. */
async function baselined(boards: Item[][], rules: string[][] = []) {
  env.sync.run(boards.map((_, i) => cfg(i + 1, rules[i] ?? [])));
  boards.forEach((items, i) => env.board(i + 1, items));
  const r = await env.run();
  expect(statuses(r).every((s) => s === "BASELINE")).toBe(true);
  env.take();
}

describe("AC-6 PollRound", () => {
  it("quét tuần tự theo seq, project lỗi không chặn project khác, báo cáo theo seq", async () => {
    await baselined([[], [], []]);
    env.scanOrder.length = 0;
    env.board(1, [{ issue: issue("A", "10:00") }]);
    env.board(3, [{ issue: issue("C", "10:00") }]);
    env.failScan.add(2);
    const r = await env.run();
    expect(env.scanOrder).toEqual([1, 2, 3]);
    expect(env.maxScanning).toBe(1);
    expect(r.projects.map((p) => p.seq)).toEqual([1, 2, 3]);
    expect(statuses(r)).toEqual(["OK", "FAIL", "OK"]);
    expect(r.projects[1]?.report).toMatchObject({ cause: { type: "github", reason: "project_not_found" } });
    expect(r.status).toBe("FAIL");
    expect(kinds(env.take())).toEqual(["ID:A:org:fake/1", "CC:A:new_issue:org:fake/1", "ID:C:org:fake/3", "CC:C:new_issue:org:fake/3"]);
  });

  it("PollCycle ném lỗi lạ → project đó FAIL internal, vòng đi tiếp", async () => {
    await baselined([[], []]);
    env.throwCycle.add(1);
    const r = await env.run();
    expect(r.projects[0]?.report).toMatchObject({ status: "FAIL", cause: { type: "internal" } });
    expect(statuses(r)).toEqual(["FAIL", "OK"]);
  });

  it("gọi run() khi đang chạy: nhận kết quả vòng đó, không quét thêm", async () => {
    await baselined([[]]);
    env.scanOrder.length = 0;
    const round = env.round();
    const [a, b] = [round.run(), round.run()];
    expect(a).toBe(b);
    await a;
    expect(env.scanOrder).toEqual([1]);
    await round.run();
    expect(env.scanOrder).toEqual([1, 1]);
  });

  it("project bỏ giữa hai vòng không quét; project thêm vào quét ở vòng sau", async () => {
    await baselined([[], []]);
    env.sync.run([cfg(1), cfg(3)]);
    env.scanOrder.length = 0;
    const r = await env.run();
    expect(env.scanOrder).toEqual([1, 3]);
    expect(statuses(r)).toEqual(["OK", "BASELINE"]);
  });

  it("không có project: báo cáo rỗng", async () => {
    const r = await env.run();
    expect(r.projects).toEqual([]);
  });
});

describe("AC-9/10 một issue trên hai board", () => {
  it("AC-9 phát hiện một lần ở project đầu, project gốc bất biến, có project_issue của cả hai", async () => {
    await baselined([[], []]);
    const x = { issue: issue("X", "10:00") };
    env.board(1, [x]);
    env.board(2, [x]);
    const r = await env.run();
    expect(kinds(env.take())).toEqual(["ID:X:org:fake/1", "CC:X:new_issue:org:fake/1"]);
    expect(statuses(r)).toEqual(["OK", "OK"]);
    expect(env.repo.getIssue("X")?.projectId).toBe(pid(1));
    expect(env.repo.listBoardsOf(["X"]).map((b) => [b.projectId, b.closed, b.onBoard])).toEqual([[pid(1), false, true], [pid(2), false, true]]);
    // chỉ project 2 thấy X đổi
    env.board(1, [{ issue: issue("X", "10:00") }]);
    env.board(2, [{ issue: issue("X", "10:30", { comments: [cm("c1", "10:30")] }) }]);
    await env.run();
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);
    expect(env.repo.getIssue("X")?.projectId).toBe(pid(1));
  });

  it("AC-10 comment mới trên hai board chỉ phát hiện một lần (projectId gốc); P1 FAIL thì P2 phát hiện", async () => {
    await baselined([[], []]);
    const x = issue("X", "10:00");
    env.board(1, [{ issue: x }]);
    env.board(2, [{ issue: x }]);
    await env.run();
    env.take();
    const withComment = issue("X", "11:00", { comments: [cm("c1", "11:00")] });
    env.board(1, [{ issue: withComment }]);
    env.board(2, [{ issue: withComment }]);
    await env.run();
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);
    const again = issue("X", "12:00", { comments: [cm("c1", "11:00"), cm("c2", "12:00")] });
    env.board(1, [{ issue: again }]);
    env.board(2, [{ issue: again }]);
    env.failScan.add(1);
    const r = await env.run();
    expect(statuses(r)).toEqual(["FAIL", "OK"]);
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);
    env.failScan.clear();
    await env.run();
    expect(env.take()).toEqual([]);
  });
});

describe("AC-11 đóng hiệu lực", () => {
  it("đóng ở P1, mở ở P2 → vẫn theo dõi; đóng cả hai → skip_closed; CLOSED đóng mọi nơi", async () => {
    await baselined([[], []], [["Done"], []]);
    const x = issue("X", "10:00");
    env.board(1, [{ issue: x }]);
    env.board(2, [{ issue: x }]);
    await env.run();
    env.take();

    const c1 = issue("X", "11:00", { comments: [cm("c1", "11:00")] });
    env.board(1, [{ issue: c1, status: "Done" }]);
    env.board(2, [{ issue: c1, status: "Doing" }]);
    await env.run();
    expect(env.repo.listBoardsOf(["X"]).map((b) => b.closed)).toEqual([true, false]);
    expect(env.repo.getIssue("X")?.closed).toBe(false);
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);

    // P2 cũng đóng (state CLOSED). Trong vòng này P1 quét trước và còn thấy P2 mở (đóng hiệu lực của P2 cập nhật ở chu kỳ P2) → vẫn phát hiện c2.
    const c2 = issue("X", "12:00", { comments: [cm("c1", "11:00"), cm("c2", "12:00")] });
    env.board(1, [{ issue: c2, status: "Done" }]);
    env.board(2, [{ issue: c2, state: "CLOSED" }]);
    await env.run();
    expect(env.repo.getIssue("X")?.closed).toBe(true);
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);

    const c3 = issue("X", "13:00", { comments: [cm("c1", "11:00"), cm("c2", "12:00"), cm("c3", "13:00")] });
    env.board(1, [{ issue: c3, state: "CLOSED" }]);
    env.board(2, [{ issue: c3, state: "CLOSED" }]);
    await env.run();
    expect(env.repo.getIssue("X")?.closed).toBe(true);
    expect(env.take()).toEqual([]);
  });
});

describe("AC-13/14 lấy mốc project mới", () => {
  it("AC-13 không báo dồn; X do P1 giữ mốc vẫn được P1 phát hiện comment; Z lưu chỉ có mốc, gốc P2", async () => {
    env.sync.run([cfg(1)]);
    env.board(1, []);
    await env.run();
    const x0 = issue("X", "10:00");
    env.board(1, [{ issue: x0 }, { issue: issue("Y", "10:00") }]);
    await env.run();
    env.take();
    env.repo.setListening("X", null);
    const m = env.repo.getIssue("X")?.ghUpdatedAt;

    const xc = issue("X", "11:00", { comments: [cm("c1", "11:00")] });
    env.board(1, [{ issue: xc }, { issue: issue("Y", "10:00") }]);
    env.board(2, [{ issue: xc }, { issue: issue("Y", "10:00") }, { issue: issue("Z", "09:00") }]);
    env.sync.run([cfg(1), cfg(2)]);
    const r = await env.run();
    expect(statuses(r)).toEqual(["OK", "BASELINE"]);
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);
    expect(m).toBe(t("10:00"));
    expect(env.repo.getIssue("Z")).toMatchObject({ projectId: pid(2), contentsLoaded: false });
    expect(env.repo.listIssues(pid(2)).map((i) => i.id)).toEqual(["X", "Y", "Z"]);
    // vòng sau W mới chỉ trên P2
    env.board(2, [{ issue: xc }, { issue: issue("Y", "10:00") }, { issue: issue("Z", "09:00") }, { issue: issue("W", "12:00") }]);
    await env.run();
    expect(kinds(env.take())).toEqual(["ID:W:org:fake/2", "CC:W:new_issue:org:fake/2"]);
  });

  it("AC-13 thứ tự ngược: P2 lấy mốc không đổi mốc X trước khi P1 phát hiện", async () => {
    env.sync.run([cfg(1)]);
    env.board(1, []);
    await env.run();
    env.board(1, [{ issue: issue("X", "10:00") }]);
    await env.run();
    env.take();
    const xc = issue("X", "11:00", { comments: [cm("c1", "11:00")] });
    env.board(1, [{ issue: xc }]);
    env.board(2, [{ issue: xc }]);
    env.sync.run([cfg(1), cfg(2)]);
    // chu kỳ P2 chạy trước P1 trong vòng này
    const p2 = new PollCycle({ github: env.github, repository: env.repo, unitOfWork: env.uow, publisher: env.bus, clock: env.clock, project: { ...cfg(2) }, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure });
    expect((await p2.run()).status).toBe("BASELINE");
    expect(env.repo.getIssue("X")?.ghUpdatedAt).toBe(t("10:00"));
    await env.run();
    expect(kinds(env.take())).toEqual(["CC:X:new_comment:org:fake/1"]);
  });

  it("AC-14 lấy mốc lại khi không ai giữ mốc: mốc tiến, nội dung giữ, V chỉ có mốc, không event", async () => {
    env.sync.run([cfg(1)]);
    env.board(1, []);
    await env.run();
    env.board(1, [{ issue: issue("X", "10:00") }]);
    await env.run();
    env.take();
    env.sync.run([]);
    env.board(1, [{ issue: issue("X", "11:00", { comments: [cm("c1", "11:00")] }) }, { issue: issue("V", "11:30") }]);
    env.sync.run([cfg(1)]);
    const r = await env.run();
    expect(statuses(r)).toEqual(["BASELINE"]);
    expect(env.take()).toEqual([]);
    expect(env.repo.getIssue("X")).toMatchObject({ ghUpdatedAt: t("11:00"), contentsLoaded: true });
    expect(env.repo.getIssue("V")).toMatchObject({ ghUpdatedAt: t("11:30"), contentsLoaded: false });
    expect(env.repo.listContents("X").map((c) => c.id)).toEqual(["title:X", "body:X"]);
  });
});

describe("AC-15 issue rời board", () => {
  it("on_board = 0 sau chu kỳ thành công, không xoá/không event; quay lại không phải issue mới; FAIL không đổi", async () => {
    await baselined([[], []]);
    const x = issue("X", "10:00");
    env.board(1, [{ issue: x }]);
    env.board(2, [{ issue: x }]);
    await env.run();
    env.take();
    env.board(2, []);
    await env.run();
    const onBoard = () => env.repo.listBoardsOf(["X"]).map((b) => [b.projectId, b.onBoard]);
    expect(onBoard()).toEqual([[pid(1), true], [pid(2), false]]);
    expect(env.repo.getIssue("X")).toBeDefined();
    expect(env.take()).toEqual([]);
    env.board(1, []);
    env.failScan.add(1);
    await env.run();
    expect(onBoard()).toEqual([[pid(1), true], [pid(2), false]]);
    env.failScan.clear();
    env.board(2, [{ issue: x }]);
    await env.run();
    expect(onBoard()).toEqual([[pid(1), false], [pid(2), true]]);
    expect(env.take()).toEqual([]);
  });
});

describe("013a review: kết quả không phụ thuộc thứ tự seq", () => {
  it("issue mới đóng ở P1, mở ở P2 cùng vòng → được phát hiện đúng một lần", async () => {
    env.clock.set("2026-11-20T09:00:00Z");
    await baselined([[], []], [["Done"], []]);
    const x = issue("X", "10:00");
    env.board(1, [{ issue: x, status: "Done" }]);
    env.board(2, [{ issue: x, status: "Doing" }]);
    await env.run();
    // P1 chỉ lưu mốc (đóng); P2 phát hiện, event mang project gốc (ADR-0021 mục 5)
    expect(kinds(env.take())).toEqual(["ID:X:org:fake/1", "CC:X:new_issue:org:fake/1"]);
    expect(env.repo.getIssue("X")).toMatchObject({ contentsLoaded: true, closed: false });
    await env.run();
    expect(env.take()).toEqual([]);
  });

  it("đóng ở cả hai, P2 mở lại + comment cùng vòng → comment không bị mất", async () => {
    await baselined([[], []], [["Done"], ["Done"]]);
    env.board(1, [{ issue: issue("X", "10:00") }]);
    env.board(2, [{ issue: issue("X", "10:00") }]);
    await env.run();
    env.board(1, [{ issue: issue("X", "10:05"), status: "Done" }]);
    env.board(2, [{ issue: issue("X", "10:05"), status: "Done" }]);
    await env.run();
    env.take();
    const c = issue("X", "10:10", { comments: [cm("C", "10:10")] });
    env.board(1, [{ issue: c, status: "Done" }]);
    env.board(2, [{ issue: c, status: "Doing" }]);
    await env.run();
    await env.run();
    expect(env.take().map((e) => (e.type === "ContentChanged" ? e.contentIds.length : 0)).some((n) => n > 0)).toBe(true);
  });

  it("issue unchanged không ghi lại hàng project_issue/closed", async () => {
    await baselined([[]]);
    env.board(1, [{ issue: issue("X", "10:00") }]);
    await env.run();
    const sqls: string[] = [];
    const raw = env.db.raw;
    const prepare = raw.prepare.bind(raw);
    raw.prepare = ((sql: string) => {
      sqls.push(sql);
      return prepare(sql);
    }) as typeof raw.prepare;
    await env.run();
    raw.prepare = prepare;
    expect(sqls.filter((q) => /INSERT[\s\S]*project_issue|UPDATE issue SET closed/i.test(q))).toEqual([]);
  });

  it("chi tiết missing vẫn ghi hàng thành viên của issue đã có", async () => {
    await baselined([[], []]);
    const x = issue("X", "10:00");
    env.board(1, [{ issue: x }]);
    env.board(2, []);
    await env.run();
    env.take();
    // P2 thấy X (cập nhật mới) nhưng chi tiết trả missing
    env.board(2, [{ issue: issue("X", "10:30") }]);
    const fetch = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async (ids) => ({ ...(await fetch(ids)), issues: [], missing: [...ids] });
    await env.run();
    expect(env.repo.listBoardsOf(["X"]).map((b) => [b.projectId, b.onBoard])).toEqual([["org:fake/1", true], ["org:fake/2", true]]);
  });

  it("discover bù mà chi tiết missing: không tạo hàng project_issue của P2, vòng sau vẫn phát hiện", async () => {
    env.clock.set("2026-11-20T09:00:00Z");
    await baselined([[], []], [["Done"], []]);
    const x = issue("X", "10:00");
    env.board(1, [{ issue: x, status: "Done" }]);
    env.board(2, [{ issue: x, status: "Doing" }]);
    const fetch = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async (ids) => ({ ...(await fetch(ids)), issues: [], missing: [...ids] });
    await env.run();
    expect(env.repo.listBoardsOf(["X"]).map((b) => b.projectId)).toEqual(["org:fake/1"]);
    expect(env.take()).toEqual([]);
    env.github.fetchIssueDetails = fetch;
    await env.run();
    expect(kinds(env.take())).toEqual(["ID:X:org:fake/1", "CC:X:new_issue:org:fake/1"]);
    expect(env.repo.getIssue("X")?.contentsLoaded).toBe(true);
  });

  it("Q-5: issue cũ ở cột Done lúc P1 lấy mốc, sau đó kéo vào board P2 (mở) → không phát hiện", async () => {
    env.sync.run([cfg(1, ["Done"]), cfg(2)]);
    env.clock.set("2026-11-20T12:00:00Z");
    env.board(1, [{ issue: issue("Y", "01:00"), status: "Done" }]);
    env.board(2, []);
    await env.run();
    env.take();
    env.board(2, [{ issue: issue("Y", "01:00"), status: "Doing" }]);
    await env.run();
    expect(env.take()).toEqual([]);
    expect(env.repo.getIssue("Y")?.contentsLoaded).toBe(false);
  });
});

describe("120a AC-12 PollRound: chu kỳ bỏ qua không phải lỗi", () => {
  it("project bị gỡ trong lúc chờ quét → SKIP, project khác vẫn chạy, gốc vòng theo project khác", async () => {
    await baselined([[], []]);
    env.board(2, [{ issue: issue("B", "10:00") }]);
    const scan = env.github.scanProject.bind(env.github);
    env.github.scanProject = async (p, o) => {
      const result = await scan(p, o);
      if (p.number === 2) env.repo.markProjectRemoved(pid(2), "2026-11-20T12:00:00.000Z");
      return result;
    };
    const r = await env.run();
    expect(statuses(r)).toEqual(["OK", "SKIP"]);
    expect(r.projects[1]?.report).toEqual({ status: "SKIP", reason: "removed", ms: 0 });
    expect(r.status).toBe("OK");
    expect(env.take()).toEqual([]);
    expect(env.repo.getIssue("B")).toBeUndefined();
  });
});

describe("120b AC-10 quy tắc đóng mới áp ở vòng poll kế tiếp", () => {
  const closedOn = (projectId: string) =>
    Object.fromEntries(env.repo.listBoardsOf(["A", "B", "C"]).filter((b) => b.projectId === projectId).map((b) => [b.issueId, b.closed]));

  it("mọi issue của lần quét tính lại theo quy tắc mới (kể cả unchanged, skip_closed); không event; issue chỉ có mốc vẫn chỉ có mốc", async () => {
    const items = (): Item[] => [
      { issue: issue("A", "10:00"), status: "Done" },
      { issue: issue("B", "10:00"), status: "Doing" },
      { issue: issue("C", "10:00"), state: "CLOSED" },
    ];
    env.sync.run([cfg(1, ["Done"])]);
    env.board(1, items());
    await env.run();
    env.take();
    expect(closedOn(pid(1))).toEqual({ A: true, B: false, C: true });
    expect(["A", "B", "C"].map((id) => env.repo.getIssue(id)?.contentsLoaded)).toEqual([false, false, false]);

    // Đổi quy tắc (như ChangeCloseRule): chưa có gì đổi trước vòng poll.
    env.repo.setCloseRule(pid(1), { statusField: "Status", closedStatuses: ["Doing"] });
    expect(closedOn(pid(1))).toEqual({ A: true, B: false, C: true });

    const r = await env.run();
    expect(statuses(r)).toEqual(["OK"]);
    expect(closedOn(pid(1))).toEqual({ A: false, B: true, C: true });
    expect(["A", "B", "C"].map((id) => env.repo.getIssue(id)?.closed)).toEqual([false, true, true]);
    // A mở ra do quy tắc, mốc GitHub không đổi: không phát hiện lại, không lấy nội dung.
    expect(env.take()).toEqual([]);
    expect(env.repo.getIssue("A")?.contentsLoaded).toBe(false);
  });

  it("đóng hiệu lực tính lại trên các board đang tính khi đổi quy tắc của một board", async () => {
    await baselined([[], []], [["Done"], []]);
    const x = issue("A", "10:00");
    env.board(1, [{ issue: x, status: "Done" }]);
    env.board(2, [{ issue: x, status: "Done" }]);
    await env.run();
    env.take();
    expect(env.repo.listBoardsOf(["A"]).map((b) => b.closed)).toEqual([true, false]);
    expect(env.repo.getIssue("A")?.closed).toBe(false);

    env.repo.setCloseRule(pid(2), { statusField: "Status", closedStatuses: ["Done"] });
    await env.run();
    expect(env.repo.listBoardsOf(["A"]).map((b) => b.closed)).toEqual([true, true]);
    expect(env.repo.getIssue("A")?.closed).toBe(true);
    expect(env.take()).toEqual([]);
  });

  it("chu kỳ dựng trước khi đổi quy tắc ghi theo quy tắc cũ; vòng sau theo quy tắc mới", async () => {
    env.sync.run([cfg(1, ["Done"])]);
    env.board(1, [{ issue: issue("A", "10:00"), status: "Done" }]);
    await env.run();
    env.take();
    const project = env.repo.getProject(pid(1))!;
    const stale = new PollCycle({
      github: env.github, repository: env.repo, unitOfWork: env.uow, publisher: env.bus, clock: env.clock,
      project, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
    });
    env.repo.setCloseRule(pid(1), { statusField: "Status", closedStatuses: [] });
    await stale.run();
    expect(closedOn(pid(1))).toEqual({ A: true });
    await env.run();
    expect(closedOn(pid(1))).toEqual({ A: false });
    expect(env.take()).toEqual([]);
  });

  it("bỏ field (closedStatuses rỗng) → lần quét không đọc Status; field không có trên board → cảnh báo status_field_missing", async () => {
    env.sync.run([cfg(1, ["Done"])]);
    env.board(1, [{ issue: issue("A", "10:00"), status: "Done" }]);
    await env.run();
    const fields: Array<string | null> = [];
    const scan = env.github.scanProject.bind(env.github);
    env.github.scanProject = async (p, o) => (fields.push(o.statusField), scan(p, o));

    env.repo.setCloseRule(pid(1), { statusField: "Status", closedStatuses: [] });
    await env.run();
    env.repo.setCloseRule(pid(1), { statusField: "ステータス", closedStatuses: ["完了"] });
    const r = await env.run();
    expect(fields).toEqual([null, "ステータス"]);
    expect(r.projects[0]?.report).toMatchObject({ warn: "status_field_missing" });
    expect(closedOn(pid(1))).toEqual({ A: false });
  });
});

describe("229 đóng từ lúc", () => {
  const T = ["2026-12-01T00:00:00.000Z", "2026-12-02T00:00:00.000Z", "2026-12-03T00:00:00.000Z", "2026-12-04T00:00:00.000Z"] as const;
  const since = (id: string) => env.repo.getIssue(id)?.closedSince;
  const runAt = async (at: string) => {
    env.clock.set(at);
    const r = await env.run();
    env.take();
    return r;
  };

  it("AC-1/3: thấy đóng lần đầu thì ghi, vẫn đóng thì giữ (kể cả có comment mới), mở lại thì xoá, đóng lần nữa tính lại", async () => {
    await baselined([[{ issue: issue("A", "10:00") }]]);
    expect(since("A")).toBeUndefined();
    env.board(1, [{ issue: issue("A", "11:00"), state: "CLOSED" }]);
    await runAt(T[0]);
    expect(since("A")).toBe(T[0]);
    env.board(1, [{ issue: issue("A", "12:00", { comments: [{ nodeId: "c1", author: "u", body: "x", createdAt: t("12:00"), updatedAt: t("12:00") }] }), state: "CLOSED" }]);
    await runAt(T[1]);
    expect(since("A")).toBe(T[0]);
    env.board(1, [{ issue: issue("A", "13:00") }]);
    await runAt(T[2]);
    expect(env.repo.getIssue("A")?.closed).toBe(false);
    expect(since("A")).toBeUndefined();
    env.board(1, [{ issue: issue("A", "14:00"), state: "CLOSED" }]);
    await runAt(T[3]);
    expect(since("A")).toBe(T[3]);
  });

  it("AC-3: mở lại mà không tải được chi tiết vẫn xoá mốc", async () => {
    await baselined([[{ issue: issue("A", "10:00"), state: "CLOSED" }]]);
    env.board(1, [{ issue: issue("A", "11:00") }]);
    env.github.fetchIssueDetails = async (ids) => ({ issues: [], missing: [...ids] });
    await runAt(T[1]);
    expect(env.repo.getIssue("A")?.closed).toBe(false);
    expect(since("A")).toBeUndefined();
  });

  it("AC-2: issue app thấy lần đầu đã đóng sẵn (lúc lấy mốc hoặc vào board sau) tính từ lúc thấy, không theo mốc GitHub", async () => {
    env.sync.run([cfg(1)]);
    env.board(1, [{ issue: issue("A", "10:00"), state: "CLOSED" }, { issue: issue("B", "10:00") }]);
    await runAt(T[0]);
    expect([since("A"), since("B")]).toEqual([T[0], undefined]);
    env.board(1, [{ issue: issue("A", "10:00"), state: "CLOSED" }, { issue: issue("B", "10:00") }, { issue: issue("C", "09:00"), state: "CLOSED" }]);
    await runAt(T[1]);
    expect([since("A"), since("C")]).toEqual([T[0], T[1]]);
  });

  it("AC-4: đóng ở một board, còn mở ở board kia thì chưa tính; đóng nốt thì tính từ lúc đó", async () => {
    await baselined([[], []], [["Done"], ["Done"]]);
    const a = issue("A", "10:00");
    env.board(1, [{ issue: a, status: "Done" }]);
    env.board(2, [{ issue: a, status: "Doing" }]);
    await runAt(T[0]);
    expect(since("A")).toBeUndefined();
    env.board(2, [{ issue: a, status: "Done" }]);
    await runAt(T[1]);
    expect(since("A")).toBe(T[1]);
    env.board(1, [{ issue: a, status: "Doing" }]);
    await runAt(T[2]);
    expect(since("A")).toBeUndefined();
  });

  it("AC-5: đổi quy tắc đóng thì issue thành đóng tính từ lần quét kế, issue thành mở mất mốc", async () => {
    env.sync.run([cfg(1, ["Done"])]);
    env.board(1, [{ issue: issue("A", "10:00"), status: "Done" }, { issue: issue("B", "10:00"), status: "Doing" }, { issue: issue("C", "10:00"), state: "CLOSED" }]);
    await runAt(T[0]);
    env.repo.setCloseRule(pid(1), { statusField: "Status", closedStatuses: ["Doing"] });
    await runAt(T[1]);
    expect(["A", "B", "C"].map(since)).toEqual([undefined, T[1], T[0]]);
  });

  it("AC-6: rời board khi đang đóng thì giữ mốc; quay lại vẫn đóng thì giữ, quay lại đã mở thì xoá", async () => {
    await baselined([[{ issue: issue("A", "10:00") }]]);
    env.board(1, [{ issue: issue("A", "11:00"), state: "CLOSED" }]);
    await runAt(T[0]);
    env.board(1, []);
    await runAt(T[1]);
    expect(since("A")).toBe(T[0]);
    env.board(1, [{ issue: issue("A", "11:00"), state: "CLOSED" }]);
    await runAt(T[2]);
    expect(since("A")).toBe(T[0]);
    env.board(1, [{ issue: issue("A", "12:00") }]);
    await runAt(T[3]);
    expect(since("A")).toBeUndefined();
  });

  it("AC-1/3: lấy mốc lại một board: issue thành đóng có mốc, issue thành mở mất mốc, issue vẫn đóng giữ mốc", async () => {
    env.sync.run([cfg(1)]);
    env.board(1, [{ issue: issue("A", "10:00") }, { issue: issue("B", "10:00"), state: "CLOSED" }, { issue: issue("C", "10:00"), state: "CLOSED" }]);
    await runAt(T[0]);
    env.sync.run([]);
    env.sync.run([cfg(1)]);
    env.board(1, [{ issue: issue("A", "11:00"), state: "CLOSED" }, { issue: issue("B", "11:00") }, { issue: issue("C", "10:00"), state: "CLOSED" }]);
    expect(statuses(await runAt(T[1]))).toEqual(["BASELINE"]);
    expect(["A", "B", "C"].map(since)).toEqual([T[1], undefined, T[0]]);
  });

  it("AC-4: thêm board thứ hai đang mở một issue đã đóng → mất mốc ngay lần lấy mốc của board đó", async () => {
    const a = issue("A", "10:00");
    env.sync.run([cfg(1, ["Done"])]);
    env.board(1, [{ issue: a, status: "Done" }]);
    await runAt(T[0]);
    expect(since("A")).toBe(T[0]);
    env.sync.run([cfg(1, ["Done"]), cfg(2, ["Done"])]);
    env.board(2, [{ issue: a, status: "Doing" }]);
    expect(statuses(await runAt(T[1]))).toEqual(["OK", "BASELINE"]);
    expect(since("A")).toBeUndefined();
  });

  it("AC-6: quét lỗi không đổi mốc nào", async () => {
    await baselined([[{ issue: issue("A", "10:00") }]]);
    env.board(1, [{ issue: issue("A", "11:00"), state: "CLOSED" }]);
    env.failScan.add(1);
    await runAt(T[0]);
    expect(since("A")).toBeUndefined();
    env.failScan.clear();
    await runAt(T[1]);
    env.failScan.add(1);
    await runAt(T[2]);
    expect(since("A")).toBe(T[1]);
  });
});
