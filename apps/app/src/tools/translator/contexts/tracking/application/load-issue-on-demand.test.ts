import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { GitHubCommentSnapshot, GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub } from "../../../test-harness/fakes.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { RecordingEventBus } from "../../../../../shared/testing/recording-event-bus.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { LoadIssueOnDemand } from "./load-issue-on-demand.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { PollCycle, type PollProjectConfig } from "./poll-cycle.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";

const t = (hm: string) => `2026-11-20T${hm}:00Z`;
const cm = (nodeId: string, hm: string, body = `text ${nodeId}`): GitHubCommentSnapshot => ({ nodeId, author: "u", body, createdAt: t(hm), updatedAt: t(hm) });
const issue = (nodeId: string, hm: string, over: Partial<GitHubIssueSnapshot> = {}): GitHubIssueSnapshot => ({
  nodeId, repo: "acme/web", number: 21, url: `https://ghes.example/acme/web/issues/21`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: ["tanaka"], updatedAt: t(hm), comments: [], ...over,
});
const URL21 = "https://ghes.example/acme/web/issues/21";
const ALL: ProjectScope = { kind: "all" };

class Env {
  db = openAppStorage({ path: ":memory:" });
  github = new FakeGitHub();
  clock = new ControllableClock();
  bus = new RecordingEventBus();
  repo = new SqliteTrackingRepository(this.db);
  project: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };
  fetchCalls = 0;
  detailCalls = 0;
  constructor() {
    const byNumber = this.github.fetchIssueByNumber.bind(this.github);
    this.github.fetchIssueByNumber = async (ref) => {
      this.fetchCalls++;
      return byNumber(ref);
    };
    const details = this.github.fetchIssueDetails.bind(this.github);
    this.github.fetchIssueDetails = async (ids) => {
      this.detailCalls++;
      return details(ids);
    };
  }
  board(...items: Array<{ issue: GitHubIssueSnapshot; state?: "OPEN" | "CLOSED" }>) {
    this.github.load({
      project: this.project,
      statusField: null,
      items: items.map((i) => ({ kind: "issue", issue: i.issue, ...(i.state ? { state: i.state } : {}) })),
    });
  }
  poll(project: PollProjectConfig = this.project) {
    this.repo.ensureProject({ id: trackedProjectId(project), owner: project.owner, ownerType: project.ownerType, number: project.number });
    return new PollCycle({
      github: this.github, repository: this.repo, unitOfWork: new SqliteUnitOfWork(this.db), publisher: this.bus,
      clock: this.clock, project, elapsedClock: () => 0, classifyStorageError: classifyStorageFailure,
    }).run();
  }
  useCase() {
    return new LoadIssueOnDemand({ github: this.github, repository: this.repo, unitOfWork: new SqliteUnitOfWork(this.db), publisher: this.bus, clock: this.clock, host: "ghes.example" });
  }
  /** Lấy mốc rồi dọn lịch sử gọi/event. */
  async baseline(...items: Array<{ issue: GitHubIssueSnapshot; state?: "OPEN" | "CLOSED" }>) {
    this.board(...items);
    expect((await this.poll()).status).toBe("BASELINE");
    this.bus.published.length = 0;
    this.detailCalls = 0;
  }
  summary() {
    return this.bus.published.map((e) => (e.type === "ContentChanged" ? `${e.reason}:${e.contentIds.join(",")}` : e.type));
  }
}
let env: Env;
beforeEach(() => {
  env = new Env();
});

describe("LoadIssueOnDemand: issue chỉ có mốc", () => {
  it("snapshot bằng mốc: tải nội dung im lặng, mốc không lùi, closed giữ nguyên; poll sau không làm gì", async () => {
    const a = issue("I_E", "10:00", { comments: [cm("Ce", "09:00")] });
    await env.baseline({ issue: a });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_E", events: 0 });
    expect(env.repo.getIssue("I_E")).toMatchObject({ contentsLoaded: true, repo: "acme/web", number: 21, url: URL21, assignees: ["tanaka"], closed: false, ghUpdatedAt: t("10:00") });
    expect(env.repo.listContents("I_E").map((c) => c.id)).toEqual(["title:I_E", "body:I_E", "comment:Ce"]);
    expect(env.bus.published).toEqual([]);
    const report = await env.poll();
    expect(report.status).toBe("OK");
    expect(env.detailCalls).toBe(0);
    expect(env.bus.published).toEqual([]);
  });

  it("snapshot mới hơn mốc, issue mở: comment sau mốc là new_comment, comment cũ và title/body im lặng, không IssueDiscovered", async () => {
    await env.baseline({ issue: issue("I_E", "10:00", { comments: [cm("C0", "09:00")] }) });
    env.board({ issue: issue("I_E", "12:00", { comments: [cm("C0", "09:00"), cm("C2", "11:00")] }) });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_E", events: 1 });
    expect(env.summary()).toEqual(["new_comment:comment:C2"]);
    expect(env.repo.getIssue("I_E")?.ghUpdatedAt).toBe(t("12:00"));
    // chu kỳ poll ngay sau: unchanged, không phát trùng
    await env.poll();
    expect(env.summary()).toEqual(["new_comment:comment:C2"]);
    expect(env.detailCalls).toBe(0);
  });

  it("issue đóng chỉ có mốc: lấy được nội dung, lưu im lặng, closed giữ true, mốc tiến tới snapshot", async () => {
    await env.baseline({ issue: issue("I_E", "10:00"), state: "CLOSED" });
    env.board({ issue: issue("I_E", "12:00", { comments: [cm("C2", "11:00")] }), state: "CLOSED" });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_E", events: 0 });
    expect(env.repo.getIssue("I_E")).toMatchObject({ closed: true, contentsLoaded: true, ghUpdatedAt: t("12:00") });
    expect(env.repo.listContents("I_E").map((c) => c.id)).toContain("comment:C2");
    expect(env.bus.published).toEqual([]);
    await env.poll();
    expect(env.bus.published).toEqual([]);
    expect(env.detailCalls).toBe(0);
  });

  it("AC-B14 issue unlisten: lưu nội dung mới, không event", async () => {
    await env.baseline({ issue: issue("I_E", "10:00", { comments: [cm("C0", "09:00")] }) });
    await env.useCase().open(URL21, ALL);
    env.repo.setListening("I_E", false);
    env.board({ issue: issue("I_E", "12:00", { comments: [cm("C0", "09:00"), cm("C2", "11:00")] }) });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_E", events: 0 });
    expect(env.bus.published).toEqual([]);
    expect(env.repo.listContents("I_E").map((c) => c.id)).toContain("comment:C2");
    expect(env.repo.getIssue("I_E")).toMatchObject({ ghUpdatedAt: t("12:00"), listening: false });
  });

  it("mốc lưu mới hơn snapshot: mốc không lùi", async () => {
    await env.baseline({ issue: issue("I_E", "12:00") });
    env.board({ issue: issue("I_E", "10:00") });
    await env.useCase().open(URL21, ALL);
    expect(env.repo.getIssue("I_E")?.ghUpdatedAt).toBe(t("12:00"));
    expect(env.repo.getIssue("I_E")?.contentsLoaded).toBe(true);
  });
});

describe("LoadIssueOnDemand: issue đã tải nội dung", () => {
  async function loaded(a: GitHubIssueSnapshot) {
    await env.baseline();
    env.board({ issue: a });
    await env.poll(); // discover
    env.bus.published.length = 0;
    env.detailCalls = 0;
  }

  it("snapshot mới hơn: comment mới → new_comment, nội dung đã biết khác hash → edited", async () => {
    await loaded(issue("I_A", "10:00", { comments: [cm("C0", "09:00")] }));
    env.board({ issue: issue("I_A", "12:00", { body: "body mới", comments: [cm("C0", "09:00"), cm("C2", "11:00")] }) });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_A", events: 2 });
    expect(env.summary()).toEqual(["new_comment:comment:C2", "edited:body:I_A"]);
    expect(env.bus.published.some((e) => e.type === "IssueDiscovered")).toBe(false);
    await env.poll();
    expect(env.bus.published).toHaveLength(2);
  });

  it("snapshot bằng mốc: không ghi gì, không event", async () => {
    await loaded(issue("I_A", "10:00"));
    env.board({ issue: issue("I_A", "10:00", { body: "khác nhưng cùng mốc" }) });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_A", events: 0 });
    expect(env.repo.listContents("I_A").find((c) => c.id === "body:I_A")?.text).toBe("body I_A");
    expect(env.bus.published).toEqual([]);
  });

  it("issue đóng đã tải nội dung, skip_closed đã tiến mốc = snapshot.updatedAt: vẫn ghi nội dung (comment sau khi đóng), im lặng", async () => {
    await loaded(issue("I_A", "10:00"));
    const withComment = issue("I_A", "12:00", { comments: [cm("C2", "11:00")] });
    env.board({ issue: withComment, state: "CLOSED" });
    await env.poll(); // skip_closed: mốc tiến 12:00, không ghi nội dung
    expect(env.repo.listContents("I_A").map((c) => c.id)).not.toContain("comment:C2");
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_A", events: 0 });
    expect(env.repo.listContents("I_A").map((c) => c.id)).toContain("comment:C2");
    expect(env.repo.getIssue("I_A")).toMatchObject({ closed: true, ghUpdatedAt: t("12:00") });
    expect(env.bus.published).toEqual([]);
  });

  it("issue đóng đã tải nội dung, snapshot mới hơn: lưu im lặng", async () => {
    await loaded(issue("I_A", "10:00"));
    env.board({ issue: issue("I_A", "10:30"), state: "CLOSED" });
    await env.poll(); // skip_closed: closed = true, mốc 10:30
    env.board({ issue: issue("I_A", "12:00", { comments: [cm("C2", "11:00")] }), state: "CLOSED" });
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_A", events: 0 });
    expect(env.repo.getIssue("I_A")).toMatchObject({ closed: true, ghUpdatedAt: t("12:00") });
    expect(env.repo.listContents("I_A").map((c) => c.id)).toContain("comment:C2");
    expect(env.bus.published).toEqual([]);
  });
});

describe("LoadIssueOnDemand: tranh chấp với PollCycle", () => {
  it("poll commit trước (trong lúc chờ GitHub): không ghi đè, không phát trùng", async () => {
    await env.baseline({ issue: issue("I_E", "10:00") });
    const newer = issue("I_E", "12:00", { comments: [cm("C2", "11:00")] });
    env.board({ issue: newer });
    const original = env.github.fetchIssueByNumber.bind(env.github);
    env.github.fetchIssueByNumber = async (ref) => {
      const snapshot = await original(ref);
      await env.poll(); // poll xử lý issue này trong lúc lời gọi GitHub còn "bay"
      return snapshot;
    };
    expect(env.summary()).toEqual([]);
    const r = await env.useCase().open(URL21, ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_E", events: 0 });
    expect(env.summary()).toEqual(["new_comment:comment:C2"]); // chỉ do poll
  });
});

describe("LoadIssueOnDemand: kết quả khác", () => {
  it("issue không có trong bảng issue → issue_not_on_board, không ghi gì", async () => {
    await env.baseline({ issue: issue("I_A", "10:00", { number: 1 }) });
    env.github.seedIssues([issue("I_A", "10:00", { number: 1 }), { ...issue("I_X", "10:00", { number: 30 }), onBoard: false }]);
    const before = env.repo.listIssues("org:fake/1");
    const r = await env.useCase().open("https://ghes.example/acme/web/issues/30", ALL);
    expect(r).toEqual({ kind: "issue_not_on_board" });
    expect(env.repo.getIssue("I_X")).toBeUndefined();
    expect(env.repo.listIssues("org:fake/1")).toEqual(before);
    expect(env.repo.listContents("I_X")).toEqual([]);
  });

  it("GitHub không trả issue → issue_not_found", async () => {
    await env.baseline();
    expect(await env.useCase().open("https://ghes.example/acme/web/issues/999", ALL)).toEqual({ kind: "issue_not_found" });
  });

  it("GitHubFailure → github_failed(reason); lỗi khác ném lên", async () => {
    await env.baseline();
    env.github.failNext(1, "not_authenticated");
    expect(await env.useCase().open(URL21, ALL)).toEqual({ kind: "github_failed", reason: "not_authenticated" });
    env.github.fetchIssueByNumber = async () => {
      throw new Error("boom");
    };
    await expect(env.useCase().open(URL21, ALL)).rejects.toThrow("boom");
  });

  it("URL sai → invalid_url và không gọi GitHub", async () => {
    expect(await env.useCase().open("abc", ALL)).toEqual({ kind: "invalid_url", reason: "invalid_url" });
    expect(await env.useCase().open("https://github.com/acme/web/issues/1", ALL)).toEqual({ kind: "invalid_url", reason: "wrong_host" });
    expect(await env.useCase().open("https://ghes.example/acme/web/pull/1", ALL)).toEqual({ kind: "invalid_url", reason: "not_issue_url" });
    expect(env.fetchCalls).toBe(0);
  });

  it("hai lần mở chồng cùng repo#number → một lần gọi GitHub; xong rồi mở lại thì gọi lại", async () => {
    await env.baseline({ issue: issue("I_E", "10:00") });
    const uc = env.useCase();
    const [a, b] = await Promise.all([uc.open(URL21, ALL), uc.open("https://GHES.example/Acme/Web/issues/21/", ALL)]);
    expect(a).toMatchObject({ kind: "opened", issueId: "I_E" });
    expect(b).toMatchObject({ kind: "opened", issueId: "I_E" });
    expect(env.fetchCalls).toBe(1);
    await uc.open(URL21, ALL);
    expect(env.fetchCalls).toBe(2);
  });
});

describe("023 AC-7 LoadIssueOnDemand.load(issueId)", () => {
  it("snapshot mới hơn mốc: opened events 1 (new_comment), nội dung từ snapshot, project gốc giữ, thẻ không đổi", async () => {
    await env.baseline({ issue: issue("I_E", "10:00", { comments: [cm("C0", "09:00")] }) });
    const cardBefore = env.repo.listIssueCards(["I_E"]).get("I_E");
    const originBefore = env.repo.getIssue("I_E")?.projectId;
    env.board({ issue: issue("I_E", "12:00", { comments: [cm("C0", "09:00"), cm("Cn", "11:00")] }) });
    const r = await env.useCase().load("I_E", ALL);
    expect(r).toEqual({ kind: "opened", issueId: "I_E", events: 1 });
    expect(env.repo.getIssue("I_E")).toMatchObject({ contentsLoaded: true, repo: "acme/web", number: 21, url: URL21, projectId: originBefore });
    expect(env.bus.published).toHaveLength(1);
    expect(env.bus.published[0]).toMatchObject({ type: "ContentChanged", reason: "new_comment", projectId: originBefore, contentIds: ["comment:Cn"] });
    expect(env.repo.listIssueCards(["I_E"]).get("I_E")).toEqual(cardBefore);
    expect(env.bus.published.some((e) => e.type === "IssueDiscovered")).toBe(false);
    await env.poll();
    expect(env.summary()).toEqual(["new_comment:comment:Cn"]);
  });

  it("snapshot không mới hơn mốc: opened events 0, nội dung lưu im lặng", async () => {
    await env.baseline({ issue: issue("I_E", "10:00", { comments: [cm("Ce", "09:00")] }) });
    expect(await env.useCase().load("I_E", ALL)).toEqual({ kind: "opened", issueId: "I_E", events: 0 });
    expect(env.repo.getIssue("I_E")?.contentsLoaded).toBe(true);
    expect(env.repo.listContents("I_E").map((c) => c.id)).toContain("comment:Ce");
    expect(env.bus.published).toEqual([]);
  });

  it("issue đóng hiệu lực và issue không theo dõi: lưu im lặng, closed giữ", async () => {
    await env.baseline({ issue: issue("I_K", "10:00", { number: 1 }), state: "CLOSED" }, { issue: issue("I_U", "10:00", { number: 2 }) });
    env.repo.setListening("I_U", false);
    env.board(
      { issue: issue("I_K", "12:00", { number: 1, comments: [cm("Ck", "11:00")] }), state: "CLOSED" },
      { issue: issue("I_U", "12:00", { number: 2, comments: [cm("Cu", "11:00")] }) },
    );
    expect(await env.useCase().load("I_K", ALL)).toEqual({ kind: "opened", issueId: "I_K", events: 0 });
    expect(env.repo.getIssue("I_K")).toMatchObject({ closed: true, contentsLoaded: true });
    expect(await env.useCase().load("I_U", ALL)).toEqual({ kind: "opened", issueId: "I_U", events: 0 });
    expect(env.repo.getIssue("I_U")?.contentsLoaded).toBe(true);
    expect(env.bus.published).toEqual([]);
  });

  it("id không có → issue_not_found, không gọi GitHub", async () => {
    await env.baseline();
    expect(await env.useCase().load("khong-co", ALL)).toEqual({ kind: "issue_not_found" });
    expect(env.detailCalls).toBe(0);
  });

  it("GitHub không trả issue (missing) → issue_unavailable, DB không đổi", async () => {
    await env.baseline({ issue: issue("I_E", "10:00") });
    env.board();
    const before = env.repo.getIssue("I_E");
    expect(await env.useCase().load("I_E", ALL)).toEqual({ kind: "issue_unavailable" });
    expect(env.repo.getIssue("I_E")).toEqual(before);
    expect(env.repo.listContents("I_E")).toEqual([]);
  });

  it("GitHubFailure → github_failed, DB không đổi; lỗi khác ném lên", async () => {
    await env.baseline({ issue: issue("I_E", "10:00") });
    const before = env.repo.getIssue("I_E");
    env.github.failNext(1, "network");
    expect(await env.useCase().load("I_E", ALL)).toEqual({ kind: "github_failed", reason: "network" });
    expect(env.repo.getIssue("I_E")).toEqual(before);
    env.github.fetchIssueDetails = async () => {
      throw new Error("boom");
    };
    await expect(env.useCase().load("I_E", ALL)).rejects.toThrow("boom");
  });

  it("hai lời gọi chồng cùng id → một lần fetchIssueDetails", async () => {
    await env.baseline({ issue: issue("I_E", "10:00") });
    const uc = env.useCase();
    const [a, b] = await Promise.all([uc.load("I_E", ALL), uc.load("I_E", ALL)]);
    expect(a).toMatchObject({ kind: "opened" });
    expect(b).toMatchObject({ kind: "opened" });
    expect(env.detailCalls).toBe(1);
  });
});

describe("117 AC-10 LoadIssueOnDemand theo phạm vi", () => {
  const P1: PollProjectConfig = { owner: "fake", ownerType: "org", number: 1, statusField: "Status", closedStatuses: [] };
  const P2: PollProjectConfig = { owner: "fake", ownerType: "org", number: 2, statusField: "Status", closedStatuses: [] };
  const ONLY_P2: ProjectScope = { kind: "only", projectIds: new Set(["org:fake/2"]) };
  const urlOf = (n: number) => `https://ghes.example/acme/web/issues/${n}`;
  const at = (nodeId: string, number: number, hm: string, over: Partial<GitHubIssueSnapshot> = {}) => issue(nodeId, hm, { number, url: urlOf(number), ...over });
  const W = at("I_W", 22, "10:00");
  const X = { ...at("I_X", 30, "10:00"), onBoard: false };
  const Z = at("I_Z", 21, "10:00");
  const Y = at("I_Y", 20, "10:00");

  function seed(p1: Array<GitHubIssueSnapshot & { onBoard?: boolean }>, p2: GitHubIssueSnapshot[]) {
    env.github.seedBoard(P1, { title: "P1", issues: p1 });
    env.github.seedBoard(P2, { title: "P2", issues: p2 });
  }

  /** P1: I_W (#22, chỉ có mốc) + #30 ngoài board; P2: I_Z (#21, chỉ có mốc), I_Y (#20, đã tải). */
  beforeEach(async () => {
    seed([W, X], [Z]);
    expect((await env.poll(P1)).status).toBe("BASELINE");
    expect((await env.poll(P2)).status).toBe("BASELINE");
    seed([W, X], [Z, Y]);
    await env.poll(P2);
    expect(env.repo.getIssue("I_Y")?.contentsLoaded).toBe(true);
    env.bus.published.length = 0;
    env.detailCalls = 0;
    env.fetchCalls = 0;
  });

  it("load ngoài phạm vi → out_of_scope, id không có → issue_not_found; cả hai không gọi GitHub", async () => {
    expect(await env.useCase().load("I_W", ONLY_P2)).toEqual({ kind: "out_of_scope" });
    expect(await env.useCase().load("khong-co", ONLY_P2)).toEqual({ kind: "issue_not_found" });
    expect(env.detailCalls).toBe(0);
    expect(env.repo.getIssue("I_W")?.contentsLoaded).toBe(false);
  });

  it("load trong phạm vi → opened; admin (all) tải được issue ngoài phạm vi của member", async () => {
    expect(await env.useCase().load("I_Z", ONLY_P2)).toEqual({ kind: "opened", issueId: "I_Z", events: 0 });
    expect(env.repo.getIssue("I_Z")?.contentsLoaded).toBe(true);
    expect(await env.useCase().load("I_W", ALL)).toEqual({ kind: "opened", issueId: "I_W", events: 0 });
    expect(env.repo.getIssue("I_W")?.contentsLoaded).toBe(true);
  });

  it.each([
    ["board P2 bị bỏ theo dõi", () => env.repo.removeProject("org:fake/2", t("11:00"))],
    ["I_Z rời P2", () => env.repo.setOnBoard("org:fake/2", ["I_Y"])],
  ])("%s trong lúc chờ GitHub (sau fetch, trước UnitOfWork) → load out_of_scope, không ghi, không event", async (_label, revoke) => {
    seed([W, X], [at("I_Z", 21, "12:00", { comments: [cm("Cz", "11:00")] }), Y]);
    const details = env.github.fetchIssueDetails.bind(env.github);
    env.github.fetchIssueDetails = async (ids) => {
      const r = await details(ids);
      revoke();
      return r;
    };
    expect(await env.useCase().load("I_Z", ONLY_P2)).toEqual({ kind: "out_of_scope" });
    expect(env.repo.getIssue("I_Z")).toMatchObject({ contentsLoaded: false, ghUpdatedAt: t("10:00") });
    expect(env.repo.listContents("I_Z")).toEqual([]);
    expect(env.bus.published).toEqual([]);
  });

  it("open URL ngoài phạm vi → out_of_scope, không ghi, không event; admin (all) mở được", async () => {
    seed([at("I_W", 22, "12:00", { comments: [cm("Cw", "11:00")] }), X], [Z, Y]);
    expect(await env.useCase().open(urlOf(22), ONLY_P2)).toEqual({ kind: "out_of_scope" });
    expect(env.repo.getIssue("I_W")).toMatchObject({ contentsLoaded: false, ghUpdatedAt: t("10:00") });
    expect(env.repo.listContents("I_W")).toEqual([]);
    expect(env.bus.published).toEqual([]);
    expect(await env.useCase().open(urlOf(22), ALL)).toMatchObject({ kind: "opened", issueId: "I_W" });
    expect(env.repo.getIssue("I_W")?.contentsLoaded).toBe(true);
  });

  it("open: GitHub null → issue_not_found (use case giữ mã thật), issue không trên board → issue_not_on_board, với phạm vi only", async () => {
    expect(await env.useCase().open(urlOf(999), ONLY_P2)).toEqual({ kind: "issue_not_found" });
    expect(await env.useCase().open(urlOf(30), ONLY_P2)).toEqual({ kind: "issue_not_on_board" });
    expect(env.repo.getIssue("I_X")).toBeUndefined();
  });

  it("open trong phạm vi: issue chỉ có mốc → opened; I_Y có comment mới → opened, events 1 (ContentChanged như ADR-0018)", async () => {
    expect(await env.useCase().open(urlOf(21), ONLY_P2)).toEqual({ kind: "opened", issueId: "I_Z", events: 0 });
    seed([W, X], [Z, at("I_Y", 20, "12:00", { comments: [cm("Cy", "11:00")] })]);
    expect(await env.useCase().open(urlOf(20), ONLY_P2)).toEqual({ kind: "opened", issueId: "I_Y", events: 1 });
    expect(env.summary()).toEqual(["new_comment:comment:Cy"]);
  });

  it("issue bị thu hồi phạm vi trong lúc open chờ GitHub → out_of_scope, không ghi", async () => {
    const byNumber = env.github.fetchIssueByNumber.bind(env.github);
    env.github.fetchIssueByNumber = async (ref) => {
      const r = await byNumber(ref);
      env.repo.removeProject("org:fake/2", t("11:00"));
      return r;
    };
    expect(await env.useCase().open(urlOf(21), ONLY_P2)).toEqual({ kind: "out_of_scope" });
    expect(env.repo.getIssue("I_Z")?.contentsLoaded).toBe(false);
  });
});
