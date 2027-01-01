import { beforeEach, describe, expect, it } from "vitest";
import type { DomainEvent } from "../../../../../shared/events/domain-event.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import type { GitHubCommentSnapshot, GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub, type SeedBoardIssue } from "../../../test-harness/fakes.ts";
import { EnqueueOnContentChanged } from "../../translation/application/enqueue-on-content-changed.ts";
import { TrackingIssueContentReader } from "../../translation/infrastructure/tracking-issue-content-reader.ts";
import { HoldJobsOnBoardScan } from "../../translation/application/hold-jobs-on-board-scan.ts";
import { SqliteTranslationJobRepository } from "../../translation/infrastructure/sqlite-translation-job-repository.ts";
import { SqliteConfiguredProjects } from "../infrastructure/sqlite-configured-projects.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { LoadIssueOnDemand } from "./load-issue-on-demand.ts";
import { PollCycle } from "./poll-cycle.ts";
import { formatPollLine } from "./poll-line.ts";
import { PollRound } from "./poll-round.ts";
import { RemoveProject } from "./remove-project.ts";
import { SetBoardScan } from "./set-board-scan.ts";

// 018: vòng quét với board tạm dừng, trên SQLite thật, event bus thật và hàng đợi dịch thật.

const t = (hm: string) => `2026-11-20T${hm}:00Z`;
const cm = (nodeId: string, hm: string): GitHubCommentSnapshot => ({ nodeId, author: "u", body: `text ${nodeId}`, createdAt: t(hm), updatedAt: t(hm) });
const issue = (nodeId: string, hm: string, over: Partial<SeedBoardIssue> & Partial<GitHubIssueSnapshot> = {}): SeedBoardIssue =>
  ({ nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: [], updatedAt: t(hm), comments: [], ...over }) as SeedBoardIssue;
const P = (n: number) => `org:fake/${n}`;

let db: Database;
let repo: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let github: FakeGitHub;
let clock: ControllableClock;
let events: DomainEvent[];
let set: SetBoardScan;
let round: PollRound;
let onDemand: LoadIssueOnDemand;
let remove: (seq: number) => void;
/** Chạy trong lúc app chờ GitHub quét board. */
let whileScanning: (() => void) | null;

const board = (n: number, ...issues: SeedBoardIssue[]) => github.seedBoard({ owner: "fake", ownerType: "org", number: n }, { title: `Board ${n}`, issues, statusOptions: ["Done"] });
const poll = async () => (await round.run()).projects.map((p) => `${p.seq} ${p.report.status}`);
const pause = (seq: number) => set.run(seq, true, 7);
const resume = (seq: number) => set.run(seq, false, 7);
const state = (n: number) => repo.getProject(P(n))!.scan.state;
const take = () => events.splice(0).map((e) => (e.type === "ContentChanged" ? `${e.issueId} ${e.reason} ${e.contentIds.join(",")}` : e.type));
const queue = () => jobs.list().map((j) => `${j.issueId}${j.held ? " giữ" : ""}: ${j.items.map((i) => `${i.contentId}=${i.reason}`).join(" ")}`);

beforeEach(async () => {
  db = openAppStorage({ path: ":memory:" });
  repo = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  github = new FakeGitHub();
  clock = new ControllableClock();
  clock.set(t("12:00"));
  events = [];
  whileScanning = null;
  const unitOfWork = new SqliteUnitOfWork(db);
  const bus = new InProcessEventBus();
  for (const type of ["ContentChanged", "IssueDiscovered", "IssueAssigneesChanged", "BoardScanPaused", "PausedIssuesReleased"] as const) bus.subscribe(type, (e) => void events.push(e));
  bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs, new TrackingIssueContentReader(repo)).handle);
  const hold = new HoldJobsOnBoardScan(jobs);
  bus.subscribe("BoardScanPaused", hold.paused);
  bus.subscribe("PausedIssuesReleased", hold.released);
  const scan = github.scanProject.bind(github);
  github.scanProject = async (p, o) => {
    const result = await scan(p, o);
    whileScanning?.();
    return result;
  };
  set = new SetBoardScan({ repository: repo, unitOfWork, publisher: bus, clock });
  onDemand = new LoadIssueOnDemand({ github, repository: repo, unitOfWork, publisher: bus, clock, host: "x" });
  const remover = new RemoveProject({ repository: repo, audience: { audienceOf: () => new Map(), usernamesOf: () => new Map() }, unitOfWork, publisher: bus, clock });
  remove = (seq) => void expect(remover.run(seq, { userId: 7, scope: { kind: "all" } })).toMatchObject({ kind: "removed" });
  round = new PollRound({
    projects: new SqliteConfiguredProjects(repo), clock,
    createCycle: (project) => new PollCycle({ github, repository: repo, unitOfWork, publisher: bus, clock, project, elapsedClock: () => 0, classifyStorageError: () => undefined }),
  });
  for (const n of [1, 2]) repo.insertProject({ id: P(n), owner: "fake", ownerType: "org", number: n, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: null });
  board(1, issue("OLD", "08:00"));
  board(2);
  await poll();
  take();
});

describe("tạm dừng (018)", () => {
  it("AC-1 vòng quét bỏ qua board tạm dừng; dữ liệu còn nguyên", async () => {
    pause(1);
    board(1, issue("OLD", "09:00"), issue("N", "09:00"));
    expect(await poll()).toEqual(["2 OK"]);
    expect(take()).toEqual(["BoardScanPaused"]);
    expect(repo.getIssue("N")).toBeUndefined();
    expect(repo.listOnBoard(P(1)).map((r) => r.issue.id)).toEqual(["OLD"]);
  });

  it("AC-1 tạm dừng mọi board thì vòng quét trống", async () => {
    pause(1);
    pause(2);
    expect(await poll()).toEqual([]);
  });

  it("AC-2 tạm dừng trong lúc chờ GitHub thì bỏ kết quả lần quét đó", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "09:00"));
    whileScanning = () => state(1) === "on" && pause(1);
    const report = (await round.run()).projects[0]!;
    expect(formatPollLine(report.report, report.seq)).toBe("[poll] SKIP project=1 reason=paused");
    expect([repo.getIssue("N"), state(1)]).toEqual([undefined, "paused"]);
    expect(take()).toEqual(["BoardScanPaused"]);
  });
});

describe("tạm dừng một board khác trong lúc vòng đang chạy (018)", () => {
  it("tới lượt board đó thì không gọi GitHub nữa", async () => {
    let calls = 0;
    whileScanning = () => {
      calls++;
      if (state(2) === "on") pause(2);
    };
    expect(await poll()).toEqual(["1 OK", "2 SKIP"]);
    expect(calls).toBe(1);
  });
});

describe("quét lại (018)", () => {
  it("AC-4, AC-5 dịch bù mọi thứ đã lỡ với lý do riêng, không phát việc assign; vòng sau báo như thường", async () => {
    board(1, issue("OLD", "08:00"), issue("A", "09:00"), issue("B", "09:00"));
    await poll();
    for (const j of jobs.list()) jobs.drop(j.id);
    pause(1);
    take();
    const missed = [
      issue("OLD", "08:00"), issue("A", "10:30", { comments: [cm("c1", "10:20")], assignees: ["an"] }), issue("B", "10:00", { body: "mới" }),
      issue("N", "10:00"), issue("X", "10:00", { status: "Done" }),
    ];
    board(1, ...missed);
    clock.set(t("13:00"));
    resume(1);
    expect(state(1)).toBe("catching_up");
    const report = (await round.run()).projects.find((p) => p.seq === 1);
    expect(formatPollLine(report!.report, 1)).toContain("[poll] OK project=1 ");
    expect(formatPollLine(report!.report, 1)).toContain(" catchUp=1 ");
    expect(take()).toEqual(["B catch_up body:B", "IssueDiscovered", "N catch_up title:N,body:N", "A catch_up comment:c1", "PausedIssuesReleased"]);
    expect(repo.getProject(P(1))!.scan).toEqual({ state: "on", pausedAt: null, pausedBy: null, resumedAt: "2026-11-20T13:00:00.000Z" });
    expect(repo.getIssue("X")).toMatchObject({ closed: true, contentsLoaded: false });
    expect(repo.getAssigneeSets(["A"]).get("A")?.logins).toEqual(["an"]);

    board(1, ...missed, issue("M", "14:00"));
    await poll();
    expect(take()).toEqual(["IssueDiscovered", "M new_issue title:M,body:M"]);
    board(1, ...missed.filter((i) => i.nodeId !== "B"), issue("B", "10:00", { body: "mới", assignees: ["binh"] }), issue("M", "14:00"));
    await poll();
    expect(take()).toEqual(["IssueAssigneesChanged"]);
  });

  it("AC-7 quét bù hỏng thì vẫn chờ; vòng sau vẫn là dịch bù", async () => {
    pause(1);
    board(1, issue("OLD", "08:00"), issue("N", "10:00"));
    pause(2);
    resume(1);
    take();
    github.failNext(1, "network");
    expect(await poll()).toEqual(["1 FAIL"]);
    expect([state(1), take()]).toEqual(["catching_up", []]);
    await poll();
    expect([state(1), take()]).toEqual(["on", ["IssueDiscovered", "N catch_up title:N,body:N", "PausedIssuesReleased"]]);
  });

  it("tạm dừng rồi quét lại trong lúc chờ GitHub: lần quét đó là quét bù", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "10:00"));
    whileScanning = () => {
      if (state(1) !== "on" || repo.getIssue("N")) return;
      pause(1);
      resume(1);
    };
    await poll();
    expect(take()).toContain("N catch_up title:N,body:N");
    expect(state(1)).toBe("on");
  });

  it("board chưa từng quét xong thì chỉ lấy mốc", async () => {
    repo.insertProject({ id: P(3), owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
    board(3, issue("T", "09:00"));
    pause(3);
    resume(3);
    take();
    const report = (await round.run()).projects.find((p) => p.seq === 3)!.report;
    expect(report).toMatchObject({ status: "BASELINE", catchUp: true });
    expect([state(3), take()]).toEqual(["on", ["PausedIssuesReleased"]]);
  });

  it("AC-3, AC-4 job đang giữ được thả lúc quét bù xong, không phải lúc bấm", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "09:00"));
    await poll();
    pause(1);
    expect(queue()).toEqual(["N giữ: title:N=new_issue body:N=new_issue"]);
    resume(1);
    expect(queue()).toEqual(["N giữ: title:N=new_issue body:N=new_issue"]);
    clock.set(t("13:00"));
    await poll();
    expect(queue()).toEqual(["N: title:N=catch_up body:N=catch_up"]);
    expect(jobs.list()[0]).toMatchObject({ priority: -1, waitingSince: "2026-11-20T13:00:00.000Z" });
  });
});

describe("issue nằm trên hai board (018 AC-8)", () => {
  it("board còn lại vẫn quét, dịch, báo; job không bị giữ", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00"));
    await poll();
    pause(1);
    expect(queue()).toEqual(["S: title:S=new_issue body:S=new_issue"]);
    take();
    board(2, issue("S", "10:00", { comments: [cm("c1", "09:30")] }));
    await poll();
    expect(take()).toEqual(["S new_comment comment:c1", "PausedIssuesReleased"]);
  });

  it("đóng hay mở theo board đang quét; quét lại thì dịch bù cả comment lúc bị coi là đóng", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00", { status: "Done" }));
    await poll();
    for (const j of jobs.list()) jobs.drop(j.id);
    expect(repo.getIssue("S")).toMatchObject({ closed: false });
    pause(1);
    board(2, issue("S", "10:00", { status: "Done", comments: [cm("c1", "09:30")] }));
    await poll();
    expect(repo.getIssue("S")).toMatchObject({ closed: true, ghUpdatedAt: t("09:00") });
    board(1, issue("OLD", "08:00"), issue("S", "10:00", { comments: [cm("c1", "09:30")] }));
    resume(1);
    take();
    await poll();
    expect(take()).toEqual(["PausedIssuesReleased", "S catch_up comment:c1", "PausedIssuesReleased"]);
    expect(repo.getIssue("S")).toMatchObject({ closed: false });
  });

  it("issue đang giữ được đưa sang board đang quét thì thả", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "09:00"));
    await poll();
    pause(1);
    board(2, issue("N", "09:00"));
    await poll();
    expect(queue()).toEqual(["N: title:N=catch_up body:N=catch_up"]);
  });

  it("tạm dừng cả hai thì giữ; quét lại một board là thả", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00"));
    await poll();
    pause(1);
    pause(2);
    expect(queue()[0]).toContain("S giữ");
    resume(2);
    await poll();
    expect(queue()).toEqual(["S: title:S=catch_up body:S=catch_up"]);
  });

  it.each([[1, 2], [2, 1]])("quét bù board %i không làm im lặng thay đổi mà board %i còn đang quét chưa kịp báo", async (p, q) => {
    const old = issue("OLD", "08:00");
    board(p, old, issue("S", "09:00"));
    board(q, issue("S", "09:00"));
    await poll();
    for (const j of jobs.list()) jobs.drop(j.id);
    pause(p);
    const changed = issue("S", "10:00", { comments: [cm("c1", "09:30")], assignees: ["an"] });
    board(p, old, changed, issue("NEW", "10:00"), issue("ONLY", "10:00"));
    board(q, changed, issue("NEW", "10:00"));
    resume(p);
    take();
    await poll();
    const seen = take();
    expect(seen).toEqual(expect.arrayContaining(["S new_comment comment:c1", "NEW new_issue title:NEW,body:NEW", "IssueAssigneesChanged", "ONLY catch_up title:ONLY,body:ONLY"]));
    expect(seen.filter((e) => e.startsWith("S ") || e.startsWith("NEW "))).toHaveLength(2);
  });

  it("board còn lại quét hỏng đúng vòng quét bù: issue nằm chung vẫn được báo, kể cả vừa assign", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00"));
    await poll();
    pause(1);
    const changed = issue("S", "10:00", { comments: [cm("c1", "09:30")], assignees: ["an"] });
    board(1, issue("OLD", "08:00", { assignees: ["an"] }), changed);
    board(2, changed);
    resume(1);
    take();
    github.failNext(1, "network");
    expect(await poll()).toEqual(["1 OK", "2 FAIL"]);
    expect(take()).toEqual(["S new_comment comment:c1", "IssueAssigneesChanged", "PausedIssuesReleased"]);
  });
});

describe("job đang giữ luôn có đường được thả (018)", () => {
  it("board cấu hình bị bỏ khỏi file lúc tạm dừng: issue sang board đang quét thì thả", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "09:00"));
    await poll();
    pause(1);
    repo.removeProject(P(1), t("12:30"));
    board(2, issue("N", "09:00"));
    await poll();
    expect(queue()).toEqual(["N: title:N=catch_up body:N=catch_up"]);
  });

  it("gỡ board tạm dừng: issue được giữ lại thì thả, trừ issue còn ở một board tạm dừng khác", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"), issue("K", "09:00"), issue("N", "09:00"));
    board(2, issue("S", "09:00"), issue("K", "09:00"));
    await poll();
    board(2, issue("K", "09:00"));
    await poll();
    pause(1);
    pause(2);
    expect(queue().map((q) => q.split(":")[0])).toEqual(["S giữ", "K giữ", "N giữ"].sort());
    take();
    remove(1);
    expect(take()).toEqual(["PausedIssuesReleased"]);
    expect(queue().filter((q) => !q.startsWith("N")).map((q) => q.split(":")[0])).toEqual(["K giữ", "S"]);
  });

  it("người dùng tự mở issue trên board tạm dừng: bản dịch đang giữ được chạy, dù nội dung không đổi", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "09:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00"));
    await poll();
    pause(1);
    take();
    expect(await onDemand.load("N", { kind: "all" })).toMatchObject({ kind: "opened", events: 1 });
    expect(queue()).toContain("N: title:N=catch_up body:N=catch_up");
    expect(take()).toEqual(["PausedIssuesReleased"]);
    expect(await onDemand.load("S", { kind: "all" })).toMatchObject({ kind: "opened", events: 0 });
  });
});

describe("board mới thêm lúc một board tạm dừng (018 AC-4)", () => {
  const addThird = () => repo.insertProject({ id: P(3), owner: "fake", ownerType: "org", number: 3, statusField: "Status", closedStatuses: [], source: "app", addedBy: null });
  const old = issue("OLD", "08:00");
  const late = issue("S", "10:00", { comments: [cm("c1", "09:30")], assignees: ["an"] });
  const missed = ["NEW catch_up title:NEW,body:NEW", "S catch_up comment:c1"];
  const about = (seen: string[]) => seen.filter((e) => /^(S|NEW) |^IssueAssignees/.test(e)).sort();

  beforeEach(async () => {
    board(1, old, issue("S", "09:00"));
    await poll();
    for (const j of jobs.list()) jobs.drop(j.id);
    clock.set(t("12:10"));
    pause(1);
    take();
    board(1, old, late, issue("NEW", "10:00"));
    board(3, late, issue("NEW", "10:00"));
    clock.set(t("12:20"));
  });

  it("cùng chờ một vòng: quét bù trước, lấy mốc sau", async () => {
    addThird();
    resume(1);
    expect(await poll()).toEqual(["1 OK", "2 OK", "3 BASELINE"]);
    expect(about(take())).toEqual(missed);
    await poll();
    expect(about(take())).toEqual([]);
  });

  it("board mới khai lại, hàng cũ còn đó mà chưa lấy mốc thì chưa tính là đang báo", async () => {
    addThird();
    repo.saveProjectIssue({ projectId: P(3), issueId: "S", closed: false, onBoard: true });
    resume(1);
    await poll();
    expect(about(take())).toEqual(missed);
  });

  it("board mới lấy mốc từ trước lúc quét lại: issue mới vẫn được dịch bù, không báo", async () => {
    addThird();
    expect(await poll()).toEqual(["2 OK", "3 BASELINE"]);
    expect(repo.getIssue("NEW")).toMatchObject({ contentsLoaded: false });
    clock.set(t("12:30"));
    resume(1);
    await poll();
    expect(take()).toContain("NEW catch_up title:NEW,body:NEW");
    expect(repo.getIssue("NEW")).toMatchObject({ contentsLoaded: true });
  });

  it("issue cũ của một board đã lấy mốc từ trước lúc dừng thì không thành issue mới", async () => {
    resume(1);
    addThird();
    board(1, old, issue("S", "09:00"));
    board(3, issue("ANCIENT", "07:00"));
    await poll();
    clock.set(t("12:30"));
    pause(1);
    board(1, old, issue("S", "09:00"), issue("ANCIENT", "07:00"));
    clock.set(t("12:40"));
    resume(1);
    take();
    await poll();
    expect(take().filter((e) => e.startsWith("ANCIENT"))).toEqual([]);
    expect(repo.getIssue("ANCIENT")).toMatchObject({ contentsLoaded: false });
  });
});

describe("thả đúng job (018)", () => {
  const head = () => queue().map((q) => q.split(":")[0]);

  it("quét bù xong: issue đã rời board, chỉ còn ở một board tạm dừng khác thì vẫn giữ", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00"));
    await poll();
    pause(1);
    pause(2);
    board(1, issue("OLD", "08:00"));
    resume(1);
    await poll();
    expect(head()).toEqual(["S giữ"]);
  });

  it("gỡ board đang chờ quét bù cũng thả issue được giữ lại", async () => {
    board(1, issue("OLD", "08:00"), issue("S", "09:00"));
    board(2, issue("S", "09:00"));
    await poll();
    board(2);
    await poll();
    pause(1);
    resume(1);
    expect(head()).toEqual(["S giữ"]);
    remove(1);
    expect(head()).toEqual(["S"]);
  });

  it("tự mở issue: thả cả khi có bản mới hơn mà nội dung không đổi, và khi board cấu hình đã bị bỏ khỏi file", async () => {
    board(1, issue("OLD", "08:00"), issue("N", "09:00"), issue("M", "09:00"));
    await poll();
    pause(1);
    expect(head()).toHaveLength(2);
    expect(head().every((h) => h!.endsWith("giữ"))).toBe(true);
    board(1, issue("OLD", "08:00"), issue("N", "10:00"), issue("M", "09:00"));
    expect(await onDemand.load("N", { kind: "all" })).toMatchObject({ events: 1 });
    repo.removeProject(P(1), t("12:30"));
    expect(await onDemand.load("M", { kind: "all" })).toMatchObject({ events: 1 });
    expect(head().filter((h) => h!.endsWith("giữ"))).toEqual([]);
  });
});
