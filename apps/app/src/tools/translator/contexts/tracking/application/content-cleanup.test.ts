import type { TranslationCacheKey } from "@app/core-translate";
import { beforeEach, describe, expect, it } from "vitest";
import type { DomainEvent } from "../../../../../shared/events/domain-event.ts";
import { InProcessEventBus } from "../../../../../shared/infrastructure/events/in-process-event-bus.ts";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteSettingStore } from "../../../../../shared/infrastructure/sqlite/sqlite-setting-store.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { cacheCutoff } from "../domain/content-cleanup.ts";
import { hasCleanedContents } from "../domain/issue.ts";
import { GitHubFailure, type GitHubCommentSnapshot, type GitHubIssueSnapshot } from "../../../shared/ports/github-gateway.port.ts";
import { FakeGitHub, type SeedBoardIssue } from "../../../test-harness/fakes.ts";
import { DropTranslationsOnContentsCleaned } from "../../translation/application/drop-translations-on-contents-cleaned.ts";
import { EnqueueOnContentChanged } from "../../translation/application/enqueue-on-content-changed.ts";
import { SqliteTranslationCache } from "../../translation/infrastructure/sqlite-translation-cache.ts";
import { SqliteTranslationJobRepository } from "../../translation/infrastructure/sqlite-translation-job-repository.ts";
import { SettingContentCleanupStore } from "../infrastructure/setting-content-cleanup-store.ts";
import { SqliteConfiguredProjects } from "../infrastructure/sqlite-configured-projects.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { CleanIssueContents, CLEANUP_ASK_BATCH, CLEANUP_BATCH, CLEANUP_CACHE_BATCH } from "./clean-issue-contents.ts";
import { cleanupPreviewId, FindCleanableIssues } from "./find-cleanable-issues.ts";
import { LoadIssueOnDemand } from "./load-issue-on-demand.ts";
import { PollCycle } from "./poll-cycle.ts";
import { PollRound } from "./poll-round.ts";
import { SetBoardScan } from "./set-board-scan.ts";
import { SetContentCleanup } from "./set-content-cleanup.ts";

// 230: dọn nội dung issue đã đóng, trên SQLite thật, event bus thật, hàng đợi dịch thật và vòng quét thật với GitHub giả.

const DAY = 86_400_000;
const T0 = Date.parse("2026-10-01T00:00:00.000Z");
/** Ngày thứ n kể từ T0. */
const day = (n: number): string => new Date(T0 + n * DAY).toISOString();
const cm = (nodeId: string, at: number, over: Partial<GitHubCommentSnapshot> = {}): GitHubCommentSnapshot => ({ nodeId, author: "suzuki", body: `bình luận ${nodeId}`, createdAt: day(at), updatedAt: day(at), ...over });
type Seed = Partial<SeedBoardIssue> & Partial<GitHubIssueSnapshot>;
const issue = (nodeId: string, at: number, over: Seed = {}): SeedBoardIssue =>
  ({ nodeId, repo: "o/r", number: 1, url: `https://x/${nodeId}`, title: `title ${nodeId}`, body: `body ${nodeId}`, assignees: [], updatedAt: day(at), comments: [], ...over }) as SeedBoardIssue;
const P = (n: number) => `org:fake/${n}`;
const NO_ONE_KEPT = { pinned: 0, interested: 0, unread: 0, involved: 0, updated: 0, used: 0, translating: 0 };

let db: Database;
let repo: SqliteTrackingRepository;
let jobs: SqliteTranslationJobRepository;
let cache: SqliteTranslationCache;
let store: SettingContentCleanupStore;
let github: FakeGitHub;
let clock: ControllableClock;
let events: DomainEvent[];
let bus: InProcessEventBus;
let unitOfWork: SqliteUnitOfWork;
let finder: FindCleanableIssues;
let cleanup: CleanIssueContents;
let set: SetContentCleanup;
let onDemand: LoadIssueOnDemand;
let round: PollRound;
/** login chữ thường → người xem đã khớp. */
let logins: Record<string, string>;
/** Các lần hỏi trạng thái GitHub. */
let asked: string[][];
/** Chạy giữa hai lô dọn. */
let betweenBatches: () => void;

const at = (n: number) => clock.set(day(n));
const board = (n: number, ...issues: SeedBoardIssue[]) => github.seedBoard({ owner: "fake", ownerType: "org", number: n }, { title: `Board ${n}`, issues, statusOptions: ["Done"] });
const poll = async () => (await round.run()).projects.map((p) => p.report.status);
const preview = (days = 30) => finder.find(days, clock.now());
const cleanable = (days = 30) => preview(days).issues.map((i) => `${i.issue.id}${i.askGitHub ? "?" : ""}`).sort();
/** Dấu của lần xem trước ngay lúc này, gồm cả bộ đệm. */
const seenNow = (days = 30) => cleanupPreviewId(days, preview(days).issues, cache.sizeOfOlder(cacheCutoff(days, clock.now())));
const enable = (days = 30) => expect(set.enable(days, seenNow(days), 7)).toMatchObject({ kind: "ok" });
const contentsOf = (id: string) => repo.listContents(id).map((c) => c.id);
const translationsOf = (id: string) => jobs.listTranslationsForIssue(id).map((t) => t.contentId);
const take = () => events.splice(0).map((e) => (e.type === "ContentChanged" ? `${e.issueId} ${e.reason} ${e.contentIds.join(",")}` : e.type));
/** Dịch hết job đang chờ. */
const translateAll = () => {
  for (let job = jobs.claimNext(clock.now().toISOString()); job; job = jobs.claimNext(clock.now().toISOString())) {
    const { id, issueId, items } = job;
    jobs.complete(id, items.map((i) => ({ contentId: i.contentId, issueId, sourceHash: "h", text: `dịch ${i.contentId}`, model: "m", translatedAt: clock.now().toISOString() })));
  }
};
/** Mọi bảng trừ những cột và bảng mà việc dọn được phép đổi. */
const everythingElse = () => {
  const tables = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as Array<{ name: string }>).map((t) => t.name).filter((n) => !["content", "content_translation", "setting"].includes(n));
  return Object.fromEntries(tables.map((t) => [t, (db.raw.prepare(`SELECT * FROM "${t}"`).all() as Array<Record<string, unknown>>).map((r) => (t === "issue" ? { ...r, contents_cleaned_at: null } : r))]));
};

/** Một hàng giả ở mỗi bảng không thuộc issue, board hay job dịch: Todo, worklog, bộ rule, memo Slack, bộ đệm bản dịch, tài khoản… */
function seedOtherTables(): string[] {
  const tables = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>).map((t) => t.name);
  const others = tables.filter((n) => !/^(issue|content|job|setting$|project|tracked_project|viewer|viewing)/.test(n));
  db.raw.exec("PRAGMA foreign_keys = OFF; PRAGMA ignore_check_constraints = ON");
  for (const t of others) {
    const columns = db.raw.prepare("SELECT name, type FROM pragma_table_info(?)").all(t) as Array<{ name: string; type: string }>;
    db.raw.prepare(`INSERT INTO "${t}" (${columns.map((c) => `"${c.name}"`).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).run(...columns.map((c) => (c.type === "TEXT" ? "x" : c.type === "BLOB" ? new Uint8Array([1]) : 1)));
  }
  db.raw.exec("PRAGMA foreign_keys = ON; PRAGMA ignore_check_constraints = OFF");
  return others;
}

beforeEach(async () => {
  db = openAppStorage({ path: ":memory:" });
  repo = new SqliteTrackingRepository(db);
  jobs = new SqliteTranslationJobRepository(db);
  store = new SettingContentCleanupStore(new SqliteSettingStore(db));
  github = new FakeGitHub();
  clock = new ControllableClock();
  cache = new SqliteTranslationCache(db, clock);
  events = [];
  logins = {};
  asked = [];
  betweenBatches = () => {};
  unitOfWork = new SqliteUnitOfWork(db);
  bus = new InProcessEventBus();
  for (const type of ["ContentChanged", "IssueDiscovered", "IssueContentsCleaned"] as const) bus.subscribe(type, (e) => void events.push(e));
  bus.subscribe("ContentChanged", new EnqueueOnContentChanged(jobs).handle);
  bus.subscribe("IssueContentsCleaned", new DropTranslationsOnContentsCleaned(jobs).handle);
  const states = github.fetchIssueStates.bind(github);
  github.fetchIssueStates = async (ids) => {
    asked.push([...ids]);
    return states(ids);
  };
  const translations = { busyIssues: jobs.busyIssues.bind(jobs), bytesOf: jobs.translationBytesOf.bind(jobs) };
  finder = new FindCleanableIssues({ repository: repo, translations, owners: { possibleViewersOf: (keys) => keys.flatMap((k) => logins[k] ?? []) } });
  cleanup = new CleanIssueContents({ finder, store, repository: repo, translations, cache, github, unitOfWork, publisher: bus, clock, yieldTurn: async () => betweenBatches() });
  set = new SetContentCleanup({ finder, cache, store, unitOfWork, clock });
  onDemand = new LoadIssueOnDemand({ github, repository: repo, unitOfWork, publisher: bus, clock, host: "x" });
  round = new PollRound({
    projects: new SqliteConfiguredProjects(repo), clock,
    createCycle: (project) => new PollCycle({ github, repository: repo, unitOfWork, publisher: bus, clock, project, elapsedClock: () => 0, classifyStorageError: () => undefined }),
  });
  for (const n of [1, 2]) repo.insertProject({ id: P(n), owner: "fake", ownerType: "org", number: n, statusField: "Status", closedStatuses: ["Done"], source: "app", addedBy: null });
  at(0);
  board(1);
  board(2);
  await poll();
});

/** Issue mở ở ngày 1, dịch xong, đóng ở ngày 2; quét lần nữa ở ngày 40. */
async function closedLongAgo(...ids: string[]): Promise<void> {
  at(1);
  board(1, ...ids.map((id) => issue(id, 1, { comments: [cm(`${id}c`, 1)] })));
  await poll();
  translateAll();
  at(2);
  board(1, ...ids.map((id) => issue(id, 2, { comments: [cm(`${id}c`, 1)], state: "CLOSED" })));
  await poll();
  at(40);
  await poll();
  take();
}

describe("chưa bật thì không xoá gì (AC-1)", () => {
  it("mặc định tắt: lượt dọn không đọc danh sách, không hỏi GitHub, không ghi gì", async () => {
    await closedLongAgo("A");
    const before = [everythingElse(), contentsOf("A"), translationsOf("A")];
    expect(store.rule()).toBeNull();
    expect(await cleanup.run()).toBeNull();
    expect([everythingElse(), contentsOf("A"), translationsOf("A")]).toEqual(before);
    expect([asked, take(), store.lastRun()]).toEqual([[], [], null]);
  });

  it("xem trước không xoá và không bật", async () => {
    await closedLongAgo("A");
    expect(cleanable()).toEqual(["A"]);
    expect([await cleanup.run(), contentsOf("A").length]).toEqual([null, 3]);
  });

  it("luật lưu bị hỏng hay có số ngày ngoài khoảng cho phép thì coi là tắt", () => {
    const settings = new SqliteSettingStore(db);
    for (const raw of ["{", "[]", "null", '{"afterDays":1,"enabledAt":"2026-10-01T00:00:00.000Z","enabledBy":7}', '{"afterDays":30}', '{"afterDays":"30","enabledAt":"x","enabledBy":7}']) {
      settings.set("tracking.contentCleanup", raw);
      expect([raw, store.rule()]).toEqual([raw, null]);
    }
  });
});

describe("bật, chỉnh, tắt (AC-3)", () => {
  it("bật phải kèm đúng danh sách vừa xem", async () => {
    await closedLongAgo("A");
    expect(set.enable(30, null, 7)).toEqual({ kind: "preview_required" });
    expect(set.enable(30, "x", 7)).toEqual({ kind: "preview_outdated" });
    const seen = seenNow();
    expect(set.enable(20, seen, 7)).toEqual({ kind: "preview_outdated" });
    repo.saveInboxPin("user:1", "A", day(40));
    expect(set.enable(30, seen, 7)).toEqual({ kind: "preview_outdated" });
    expect(store.rule()).toBeNull();
    repo.deleteInboxPin("user:1", "A");
    expect(set.enable(30, seen, 7)).toEqual({ kind: "ok", rule: { afterDays: 30, enabledAt: day(40), enabledBy: 7, includesCache: true }, changed: true });
    expect(contentsOf("A")).toHaveLength(3); // bật không tự xoá
  });

  it("hạ số ngày phải xem lại; nâng hay tắt thì không; bật lại sau khi tắt phải xem lại", () => {
    at(40);
    enable(30);
    expect(set.enable(30, null, 8)).toMatchObject({ rule: { enabledBy: 7 }, changed: false });
    expect(set.enable(14, null, 8)).toEqual({ kind: "preview_required" });
    expect(set.enable(60, null, 8)).toMatchObject({ rule: { afterDays: 60, enabledBy: 8 }, changed: true });
    expect([set.disable(), set.disable()]).toEqual([{ kind: "ok", rule: null, changed: true }, { kind: "ok", rule: null, changed: false }]);
    expect(set.enable(60, null, 8)).toEqual({ kind: "preview_required" });
  });
});

describe("dọn gì, giữ gì (AC-2, AC-4)", () => {
  it("xoá body, comment và bản dịch của chúng; mọi thứ khác nguyên vẹn", async () => {
    await closedLongAgo("A", "B");
    at(40);
    repo.saveReadMark("user:1", "A", { readUpTo: day(3), unreadSince: null, assignedAt: null });
    repo.saveManualInterest("user:1", "A", { state: "off", at: day(3) });
    const bytes = repo.cleanableBytesOf(["A", "B"]);
    const text = Buffer.byteLength("body A") + Buffer.byteLength("bình luận Ac");
    expect(bytes).toEqual(new Map([["A", text], ["B", text]]));
    const translated = Buffer.byteLength("dịch body:A") + Buffer.byteLength("dịch comment:Ac");
    expect(seedOtherTables()).toEqual(expect.arrayContaining(["todo_task", "worklog_logged_entry", "logging_rule_set_version", "catchup_memo", "translation", "user_account"]));
    const rest = everythingElse();
    enable();
    expect(await cleanup.run()).toEqual({ startedAt: day(40), finishedAt: day(40), cleaned: 2, bytes: 2 * (text + translated), cacheEntries: 0, cacheBytes: 0, unconfirmed: 0, githubFailed: null });
    for (const id of ["A", "B"]) expect([contentsOf(id), translationsOf(id), repo.getIssue(id)]).toMatchObject([[`title:${id}`], [`title:${id}`], { contentsLoaded: true, contentsCleanedAt: day(40), closedSince: day(2) }]);
    expect(everythingElse()).toEqual(rest);
    expect([take(), asked, store.lastRun()]).toMatchObject([["IssueContentsCleaned"], [], { cleaned: 2 }]);
    expect(await cleanup.run()).toMatchObject({ cleaned: 0, bytes: 0 });
  });

  it("job dịch hỏng từ lâu của issue bị bỏ cùng, không để hàng đợi báo hỏng mãi", async () => {
    at(1);
    board(1, issue("A", 1));
    await poll();
    jobs.fail(jobs.claimNext(day(1))!.id, "bad_output", day(1));
    at(2);
    board(1, issue("A", 2, { state: "CLOSED" }));
    await poll();
    at(40);
    await poll();
    enable();
    expect([await cleanup.run(), jobs.list()]).toMatchObject([{ cleaned: 1 }, []]);
  });

  it("issue chỉ có mốc, hay đóng mà chưa biết từ lúc nào, thì không có gì để dọn", async () => {
    at(1);
    board(1, issue("M", 1, { state: "CLOSED" }));
    await poll();
    repo.saveIssue({ id: "U", projectId: P(1), ghUpdatedAt: day(1), closed: true, contentsLoaded: true, repo: "o/r", number: 2, url: "u", assignees: [] });
    at(400);
    expect(preview()).toEqual({ issues: [], kept: NO_ONE_KEPT });
  });
});

describe("issue nào được miễn (AC-5)", () => {
  it("chưa đủ ngày thì chưa; đúng ngày thì dọn", async () => {
    await closedLongAgo("A");
    clock.set(new Date(Date.parse(day(32)) - 1).toISOString());
    expect(cleanable()).toEqual([]);
    at(32);
    expect(cleanable()).toEqual(["A"]);
  });

  it("Ghim, Quan tâm tay, đánh dấu chưa đọc của bất kỳ ai; chỉ chưa đọc vì có bản dịch mới thì không tính", async () => {
    await closedLongAgo("A", "B", "C", "D");
    repo.saveReadMark("user:3", "D", { readUpTo: null, unreadSince: day(39), assignedAt: null });
    repo.saveReadMark("user:3", "C", { readUpTo: null, unreadSince: null, assignedAt: day(1) });
    repo.saveInboxPin("user:1", "A", day(3));
    repo.saveManualInterest("user:2", "B", { state: "on", at: day(3) });
    repo.saveManualInterest("user:2", "C", { state: "off", at: day(3) });
    expect(preview()).toMatchObject({ issues: [{ issue: { id: "C" } }], kept: { ...NO_ONE_KEPT, pinned: 1, interested: 1, unread: 1 } });
    enable();
    await cleanup.run();
    expect(["A", "B", "C", "D"].map((id) => contentsOf(id).length)).toEqual([3, 3, 1, 3]);
  });

  it("được nhắc tên hay đã comment thì nút Quan tâm đang bật: giữ; người đó Bỏ quan tâm, hay login chưa khớp ai, thì không", async () => {
    at(1);
    board(1, issue("A", 1, { body: "@Nam xem giúp" }), issue("B", 1, { comments: [cm("b1", 1, { author: "Nam" })] }), issue("C", 1, { comments: [cm("c1", 1, { author: "ai-do" })] }));
    await poll();
    translateAll();
    at(2);
    board(1, issue("A", 2, { body: "@Nam xem giúp", state: "CLOSED" }), issue("B", 2, { comments: [cm("b1", 1, { author: "Nam" })], state: "CLOSED" }), issue("C", 2, { comments: [cm("c1", 1, { author: "ai-do" })], state: "CLOSED" }));
    await poll();
    at(40);
    await poll();
    expect(cleanable()).toEqual(["A", "B", "C"]);
    logins = { nam: "user:5" };
    expect([cleanable(), preview().kept.involved]).toEqual([["C"], 2]);
    repo.saveManualInterest("user:5", "A", { state: "off", at: day(5) });
    expect([cleanable(), preview().kept.involved]).toEqual([["A", "C"], 1]);
  });

  it("GitHub còn cập nhật, có người vừa tải lại, vừa có bản dịch, hay còn việc dịch", async () => {
    await closedLongAgo("A", "B", "C", "D", "E");
    at(20);
    board(1, ...["A", "B", "C", "D", "E"].map((id) => issue(id, id === "A" ? 20 : 2, { comments: [cm(`${id}c`, 1)], state: "CLOSED" })));
    await poll();
    repo.setContentsFetched("B", day(20));
    repo.setLastTranslatedAt("C", day(20));
    jobs.requestTranslation({ projectId: P(1), issueId: "D", contentIds: ["body:D"], occurredAt: day(3), requester: { userId: 1, keyRule: "app" } });
    at(40);
    await poll();
    expect([cleanable(), preview().kept]).toEqual([["E"], { ...NO_ONE_KEPT, updated: 1, used: 2, translating: 1 }]);
    // job đang giữ hay vừa hỏng cũng là còn việc
    jobs.hold(["D"]);
    expect(preview().kept.translating).toBe(1);
    jobs.release(["D"], day(3));
    jobs.fail(jobs.claimNext(day(20))!.id, "bad_output", day(20));
    expect(preview().kept.translating).toBe(1);
    at(51);
    expect(preview().kept).toEqual(NO_ONE_KEPT);
  });

  it("issue còn mở ở một board khác đang quét thì không phải là đóng", async () => {
    at(1);
    board(1, issue("A", 1));
    board(2, issue("A", 1));
    await poll();
    at(2);
    board(1, issue("A", 2, { state: "OPEN", status: "Done" }));
    board(2, issue("A", 2));
    await poll();
    at(60);
    await poll();
    expect(preview()).toEqual({ issues: [], kept: NO_ONE_KEPT });
  });
});

describe("issue app không còn quét: hỏi GitHub trước (AC-6)", () => {
  const offBoard = (...rest: SeedBoardIssue[]) => board(1, ...rest.map((i) => ({ ...i, onBoard: false })));

  it("còn đóng và lâu không đổi thì dọn; mở lại, vừa đổi, hay không đọc được nữa thì giữ", async () => {
    await closedLongAgo("A", "B", "C", "D");
    at(41);
    offBoard(issue("A", 2, { state: "CLOSED" }), issue("B", 2, { state: "OPEN" }), issue("C", 39, { state: "CLOSED" }));
    await poll();
    expect(cleanable()).toEqual(["A?", "B?", "C?", "D?"]);
    enable();
    expect(await cleanup.run()).toMatchObject({ cleaned: 1, unconfirmed: 3, githubFailed: null });
    expect(["A", "B", "C", "D"].map((id) => contentsOf(id).length)).toEqual([1, 3, 3, 3]);
  });

  it("GitHub hỏng thì giữ hết phần phải hỏi, phần app tự biết vẫn dọn", async () => {
    await closedLongAgo("A", "B");
    at(41);
    board(1, issue("A", 2, { state: "CLOSED" }), issue("B", 2, { state: "CLOSED", onBoard: false }));
    await poll();
    github.failNext(1, "network");
    enable();
    expect(await cleanup.run()).toMatchObject({ cleaned: 1, unconfirmed: 0, githubFailed: "network" });
    expect([contentsOf("A").length, contentsOf("B").length]).toEqual([1, 3]);
    expect(await cleanup.run()).toMatchObject({ cleaned: 1, githubFailed: null });
  });

  it("board tạm dừng, hay board quét không được quá một ngày, cũng phải hỏi", async () => {
    await closedLongAgo("A");
    new SetBoardScan({ repository: repo, unitOfWork, publisher: bus, clock }).run(1, true, 7);
    expect(cleanable()).toEqual(["A?"]);
    new SetBoardScan({ repository: repo, unitOfWork, publisher: bus, clock }).run(1, false, 7);
    expect(cleanable()).toEqual(["A?"]);
    await poll();
    expect(cleanable()).toEqual(["A"]);
    github.scanProject = async () => { throw new GitHubFailure("network"); };
    at(41);
    expect(cleanable()).toEqual(["A"]);
    clock.set(new Date(Date.parse(day(41)) + 1).toISOString());
    await poll();
    expect(cleanable()).toEqual(["A?"]);
  });

  it(`hỏi ${CLEANUP_ASK_BATCH} issue một lần`, async () => {
    const ids = Array.from({ length: CLEANUP_ASK_BATCH + 1 }, (_, i) => `I${i}`);
    await closedLongAgo(...ids);
    at(41);
    offBoard(...ids.map((id) => issue(id, 2, { state: "CLOSED" })));
    await poll();
    enable();
    expect(await cleanup.run()).toMatchObject({ cleaned: ids.length });
    expect(asked.map((a) => a.length)).toEqual([CLEANUP_ASK_BATCH, 1]);
  });
});

describe("mỗi lô xét lại từ đầu (AC-7)", () => {
  const ids = Array.from({ length: CLEANUP_BATCH + 2 }, (_, i) => `I${String(i).padStart(3, "0")}`);
  const cleaned = () => ids.filter((id) => repo.getIssue(id)!.contentsCleanedAt !== undefined);

  it("admin tắt giữa chừng thì lô sau không xoá nữa", async () => {
    await closedLongAgo(...ids);
    enable();
    betweenBatches = () => void set.disable();
    expect(await cleanup.run()).toMatchObject({ cleaned: CLEANUP_BATCH });
    expect(cleaned()).toHaveLength(CLEANUP_BATCH);
  });

  it("tắt rồi bật lại cùng số ngày giữa chừng thì lượt đó vẫn dọn đủ", async () => {
    await closedLongAgo(...ids, ...ids.map((id) => `${id}x`));
    enable();
    let step = 0;
    betweenBatches = () => {
      step++;
      if (step === 1) set.disable();
      if (step !== 2) return;
      clock.set(new Date(Date.parse(day(40)) + 1000).toISOString());
      enable();
    };
    expect(await cleanup.run()).toMatchObject({ cleaned: 2 * ids.length });
  });

  it("issue vừa được Ghim hay mở lại giữa chừng thì được giữ", async () => {
    await closedLongAgo(...ids);
    enable();
    betweenBatches = () => {
      const [pin, open] = ids.filter((id) => !cleaned().includes(id));
      if (pin === undefined || open === undefined) return;
      repo.saveInboxPin("user:1", pin, day(40));
      repo.setIssueClosed(open, false, day(40));
    };
    expect(await cleanup.run()).toMatchObject({ cleaned: CLEANUP_BATCH });
  });

  it("board bị tạm dừng giữa chừng thì các issue còn lại không bị dọn khi chưa hỏi GitHub", async () => {
    await closedLongAgo(...ids);
    enable();
    betweenBatches = () => void new SetBoardScan({ repository: repo, unitOfWork, publisher: bus, clock }).run(1, true, 7);
    expect([await cleanup.run(), cleaned().length, asked]).toMatchObject([{ cleaned: CLEANUP_BATCH }, CLEANUP_BATCH, []]);
  });

  it("issue phải hỏi GitHub mà mở lại trong lúc chờ trả lời thì được giữ", async () => {
    await closedLongAgo("A");
    at(41);
    board(1, issue("A", 2, { state: "CLOSED", onBoard: false }));
    await poll();
    enable();
    const states = github.fetchIssueStates;
    github.fetchIssueStates = async (list) => {
      const answer = await states(list);
      repo.setIssueClosed("A", false, day(41));
      return answer;
    };
    expect([await cleanup.run(), contentsOf("A").length]).toMatchObject([{ cleaned: 0 }, 3]);
  });

  it("xoá bản dịch hỏng thì nội dung cũng còn nguyên", async () => {
    await closedLongAgo("A");
    enable();
    jobs.deleteTranslationsForIssues = () => { throw new Error("hỏng"); };
    await expect(cleanup.run()).rejects.toThrow("hỏng");
    expect([contentsOf("A").length, translationsOf("A").length, repo.getIssue("A")?.contentsCleanedAt, cleanup.isRunning()]).toEqual([3, 3, undefined, false]);
  });

  it("gọi lúc đang chạy thì nhận lại lượt đó", async () => {
    await closedLongAgo(...ids);
    enable();
    const first = cleanup.run();
    expect([cleanup.isRunning(), cleanup.run() === first]).toEqual([true, true]);
    expect(await first).toMatchObject({ cleaned: ids.length });
    expect([cleanup.isRunning(), take()]).toEqual([false, ["IssueContentsCleaned", "IssueContentsCleaned"]]);
  });

  it("admin hạ số ngày lúc đang chạy thì lượt đó dọn luôn theo số mới, số đếm cộng dồn", async () => {
    await closedLongAgo("A");
    at(25);
    board(1, issue("A", 2, { comments: [cm("Ac", 1)], state: "CLOSED" }), issue("B", 1));
    await poll();
    await onDemand.load("B", { kind: "all" });
    translateAll();
    repo.setContentsFetched("B", day(1));
    repo.setIssueClosed("B", true, day(25));
    at(45);
    board(1, issue("A", 2, { comments: [cm("Ac", 1)], state: "CLOSED" }), issue("B", 1, { state: "CLOSED" }));
    await poll();
    expect([cleanable(30), cleanable(14)]).toEqual([["A"], ["A", "B"]]);
    enable(30);
    betweenBatches = () => void (store.rule()?.afterDays === 30 && enable(14));
    expect(await cleanup.run()).toMatchObject({ cleaned: 2 });
  });

  it("app đang tắt thì không mở transaction nào nữa", async () => {
    await closedLongAgo(...ids);
    enable();
    betweenBatches = () => cleanup.stop();
    expect([await cleanup.run(), cleaned().length, store.lastRun()]).toEqual([null, CLEANUP_BATCH, null]);
  });
});

describe("đọc lại từ GitHub (AC-8)", () => {
  async function cleanedA(): Promise<void> {
    await closedLongAgo("A");
    enable();
    await cleanup.run();
    take();
  }

  it("có người tải lại: đủ nội dung, không tạo job, không event; không bị dọn lại cho tới khi đủ ngày nữa", async () => {
    await cleanedA();
    at(41);
    expect(await onDemand.load("A", { kind: "all" })).toMatchObject({ kind: "opened", events: 0 });
    expect([contentsOf("A").sort(), translationsOf("A"), take(), jobs.list()]).toEqual([["body:A", "comment:Ac", "title:A"], ["title:A"], [], []]);
    expect(repo.getIssue("A")).toMatchObject({ closed: true, closedSince: day(2), contentsFetchedAt: day(41) });
    expect([hasCleanedContents(repo.getIssue("A")!), repo.countCleaned()]).toEqual([false, 0]);
    repo.setContentsFetched("A", day(40)); // tải lại ngay lúc vừa dọn: cùng mốc vẫn là đã tải lại
    expect([hasCleanedContents(repo.getIssue("A")!), repo.countCleaned(), repo.listClosedWithContents().length]).toEqual([false, 0, 1]);
    repo.setContentsFetched("A", day(41));
    await poll();
    expect([cleanable(), preview().kept.used]).toEqual([[], 1]);
    at(71);
    await poll();
    expect(cleanable()).toEqual(["A"]);
    enable(14);
    expect(await cleanup.run()).toMatchObject({ cleaned: 1 });
    expect([contentsOf("A"), repo.countCleaned()]).toEqual([["title:A"], 1]);
  });

  it("đã tải lại rồi issue mới mở lại: vẫn được dịch bù vì bản dịch cũ đã mất; comment mới vẫn báo", async () => {
    await cleanedA();
    at(41);
    await onDemand.load("A", { kind: "all" });
    at(50);
    board(1, issue("A", 50, { comments: [cm("Ac", 1), cm("moi", 50)] }));
    await poll();
    expect(take()).toEqual(["A new_comment comment:moi", "A catch_up title:A,body:A,comment:Ac"]);
    expect(repo.getIssue("A")?.contentsCleanedAt).toBeUndefined();
    await poll();
    expect(take()).toEqual([]);
  });

  it("đã tải lại rồi chỉ kéo ra khỏi cột đóng (mốc GitHub không đổi) cũng dịch bù", async () => {
    await cleanedA();
    at(41);
    await onDemand.load("A", { kind: "all" });
    board(1, issue("A", 2, { comments: [cm("Ac", 1)] }));
    await poll();
    expect(take()).toEqual(["A catch_up title:A,body:A,comment:Ac"]);
  });

  it("issue chưa từng bị dọn mà có người tải lúc đóng thì mở lại như cũ, không dịch bù", async () => {
    at(1);
    board(1, issue("M", 1, { state: "CLOSED" }));
    await poll();
    await onDemand.load("M", { kind: "all" });
    at(5);
    board(1, issue("M", 5));
    await poll();
    expect(take()).toEqual([]);
  });

  it("GitHub không trả issue nữa thì vẫn là đã dọn", async () => {
    await cleanedA();
    board(1);
    expect(await onDemand.load("A", { kind: "all" })).toEqual({ kind: "issue_unavailable" });
    expect(repo.getIssue("A")?.contentsCleanedAt).toBe(day(40));
  });
});

describe("title của issue đã dọn mà mở lại (AC-9)", () => {
  it("việc dịch lỗi từ trước khi dọn: title cũng được dịch bù, không kẹt tiếng Nhật", async () => {
    at(1);
    board(1, issue("A", 1));
    await poll();
    jobs.fail(jobs.claimNext(day(1))!.id, "bad_output", day(1));
    at(2);
    board(1, issue("A", 2, { state: "CLOSED" }));
    await poll();
    at(40);
    await poll();
    enable();
    await cleanup.run();
    expect(translationsOf("A")).toEqual([]);
    at(50);
    board(1, issue("A", 50));
    await poll();
    translateAll();
    expect(translationsOf("A").sort()).toEqual(["body:A", "title:A"]);
  });
});

describe("mở lại issue đã dọn (AC-9)", () => {
  beforeEach(async () => {
    await closedLongAgo("A");
    enable();
    await cleanup.run();
    take();
    at(50);
  });

  it("không phải issue mới, comment cũ không phải comment mới; comment tới sau vẫn báo", async () => {
    board(1, issue("A", 50, { comments: [cm("Ac", 1), cm("moi", 50)] }));
    await poll();
    expect(take()).toEqual(["A new_comment comment:moi", "A catch_up title:A,body:A,comment:Ac"]);
    expect(jobs.list().map((j) => j.items.map((i) => `${i.contentId}=${i.reason}`).sort())).toEqual([["body:A=catch_up", "comment:Ac=catch_up", "comment:moi=new_comment", "title:A=catch_up"]]);
    expect(repo.getIssue("A")).toMatchObject({ closed: false });
    expect([repo.getIssue("A")?.contentsCleanedAt, repo.getIssue("A")?.closedSince]).toEqual([undefined, undefined]);
    await poll();
    expect(take()).toEqual([]);
  });

  it("chỉ kéo ra khỏi cột đóng, GitHub không đổi mốc, cũng lấy lại", async () => {
    board(1, issue("A", 2, { comments: [cm("Ac", 1)] }));
    await poll();
    expect([take(), contentsOf("A").length]).toEqual([["A catch_up title:A,body:A,comment:Ac"], 3]);
  });

  it("chưa lấy được chi tiết thì vòng sau thử lại", async () => {
    board(1, issue("A", 50, { comments: [cm("Ac", 1)] }));
    const details = github.fetchIssueDetails.bind(github);
    github.fetchIssueDetails = async (ids) => ({ issues: [], missing: [...ids] });
    await poll();
    expect([take(), contentsOf("A")]).toEqual([[], ["title:A"]]);
    github.fetchIssueDetails = details;
    await poll();
    expect([take(), contentsOf("A").length]).toEqual([["A catch_up title:A,body:A,comment:Ac"], 3]);
  });

  it("thấy lại ở một board khác cũng không phải issue mới", async () => {
    board(2, issue("A", 50, { comments: [cm("Ac", 1)] }));
    await poll();
    expect(take()).toEqual(["A catch_up title:A,body:A,comment:Ac"]);
  });

  it("issue ở hai board (mốc đứng yên lúc đóng): comment từ trước khi dọn không thành comment mới", async () => {
    at(51);
    for (const n of [1, 2]) board(n, issue("T", 51, { comments: [cm("Tc", 51)] }));
    await poll();
    translateAll();
    at(52);
    for (const n of [1, 2]) board(n, issue("T", 52, { comments: [cm("Tc", 51)], state: "CLOSED" }));
    await poll();
    at(53);
    const old = [cm("Tc", 51), cm("lucDong", 53)];
    for (const n of [1, 2]) board(n, issue("T", 53, { comments: old, state: "CLOSED" }));
    await poll();
    at(90);
    await poll();
    expect(await cleanup.run()).toMatchObject({ cleaned: 1 });
    at(95);
    board(1, issue("T", 95, { comments: [...old, cm("moi", 95)] }));
    board(2, issue("T", 95, { comments: [...old, cm("moi", 95)], status: "Done" }));
    take();
    await poll();
    expect(take()).toEqual(["T new_comment comment:moi", "T catch_up title:T,body:T,comment:Tc,comment:lucDong"]);
  });

  it("comment viết giữa lần quét cuối và lúc dọn vẫn là comment mới, dù issue ở hai board", async () => {
    const boards = (at_: number, comments: GitHubCommentSnapshot[], state: "OPEN" | "CLOSED") => { for (const n of [1, 2]) board(n, issue("T", at_, { comments, state })); };
    at(51);
    boards(51, [cm("Tc", 51)], "OPEN");
    await poll();
    translateAll();
    at(52);
    boards(52, [cm("Tc", 51)], "CLOSED");
    await poll();
    at(90);
    await poll();
    at(90 + 20 / 24);
    expect(await cleanup.run()).toMatchObject({ cleaned: 1 });
    at(95);
    boards(95, [cm("Tc", 51), cm("sat", 90 + 10 / 24)], "OPEN");
    take();
    await poll();
    expect(take()).toEqual(["T new_comment comment:sat", "T catch_up title:T,body:T,comment:Tc"]);
  });

  it("issue đã Huỷ dịch thì lấy lại nội dung mà không dịch", async () => {
    repo.setListening("A", false);
    board(1, issue("A", 50, { comments: [cm("Ac", 1)] }));
    await poll();
    expect([take(), jobs.list(), contentsOf("A").length, repo.getIssue("A")?.contentsCleanedAt]).toEqual([[], [], 3, undefined]);
    github.fetchIssueDetails = async () => { throw new Error("đã lấy rồi, không được lấy lại mỗi vòng"); };
    await poll();
    expect(contentsOf("A")).toHaveLength(3);
  });

  it("có người mở bằng URL trước vòng quét: lấy lại và dịch bù; vòng quét sau không làm lại", async () => {
    repo.setIssueClosed("A", false, day(50));
    board(1, issue("A", 2, { comments: [cm("Ac", 1)] }));
    expect(await onDemand.load("A", { kind: "all" })).toMatchObject({ events: 1 });
    expect(take()).toEqual(["A catch_up title:A,body:A,comment:Ac"]);
    await poll();
    expect(take()).toEqual([]);
  });

  it("vẫn đóng, kể cả có comment mới, thì không lấy lại", async () => {
    board(1, issue("A", 50, { state: "CLOSED", comments: [cm("Ac", 1), cm("moi", 50)] }));
    await poll();
    expect([take(), contentsOf("A")]).toEqual([[], ["title:A"]]);
  });
});

describe("bộ đệm bản dịch (231)", () => {
  const keyOf = (source: string, over: Partial<TranslationCacheKey> = {}): TranslationCacheKey => ({ sourceHash: source, direction: "ja-vi", glossaryVersion: "g", promptVersion: "p", configuredModel: "", ...over });
  /** Dịch (và lưu vào bộ đệm) các đoạn vào ngày `n`; mỗi đoạn 4 byte chữ. */
  const translatedOn = async (n: number, ...sources: string[]) => {
    const now = clock.now().toISOString();
    at(n);
    await cache.store(sources.map((s) => ({ key: keyOf(s), value: { text: "dich", model: "m" } })));
    clock.set(now);
  };
  const cached = () => (db.raw.prepare("SELECT DISTINCT source_hash h FROM translation ORDER BY h").all() as Array<{ h: string }>).map((r) => r.h);
  const many = Array.from({ length: CLEANUP_CACHE_BATCH + 3 }, (_, i) => `s${String(i).padStart(4, "0")}`);
  /** Luật lưu từ bản chưa có phần bộ đệm. */
  const ruleFrom230 = () => new SqliteSettingStore(db).set("tracking.contentCleanup", JSON.stringify({ afterDays: 30, enabledAt: day(39), enabledBy: 7 }));

  beforeEach(() => at(40));

  it("AC-1 chưa bật thì không xoá đoạn nào, kể cả khi đã xem trước", async () => {
    await translatedOn(1, "cu");
    expect(cache.sizeOfOlder(cacheCutoff(30, clock.now()))).toEqual({ entries: 1, bytes: 4 });
    expect([await cleanup.run(), cached()]).toEqual([null, ["cu"]]);
  });

  it("AC-3 xoá đoạn dịch từ trước số ngày đó, giữ đoạn mới hơn; mọi bảng khác không đổi một hàng", async () => {
    await closedLongAgo("A");
    repo.saveInboxPin("user:1", "A", day(3));
    await translatedOn(1, "cu", "cu-dich-lai");
    await cache.store([{ key: keyOf("cu", { configuredModel: "sonnet" }), value: { text: "moi", model: "m" } }]);
    await translatedOn(20, "moi", "cu-dich-lai");
    seedOtherTables();
    const rest = { ...everythingElse(), translation: null };
    const contents = [contentsOf("A"), jobs.listTranslationsForIssue("A")];
    enable();
    expect(await cleanup.run()).toMatchObject({ cleaned: 0, bytes: 0, cacheEntries: 1, cacheBytes: 4 });
    expect(cached()).toEqual(["cu", "cu-dich-lai", "moi", "x"]); // "cu" còn bản của model khác, vừa dịch hôm nay
    expect([(await cache.lookup([keyOf("cu")])).size, { ...everythingElse(), translation: null }, contentsOf("A"), jobs.listTranslationsForIssue("A")]).toEqual([0, rest, ...contents]);
    expect(store.lastRun()).toMatchObject({ cacheEntries: 1, cacheBytes: 4 });
  });

  it("AC-3 tính theo ngày giờ VN: danh sách đứng yên cả ngày, và không đoạn nào bị xoá trước khi đủ số ngày", async () => {
    clock.set("2026-10-10T16:59:59Z"); // 23:59:59 ngày 10 giờ VN
    await cache.store([{ key: keyOf("dem-10"), value: { text: "dich", model: null } }]);
    clock.set("2026-10-10T17:00:00Z"); // 0 giờ ngày 11
    await cache.store([{ key: keyOf("sang-11"), value: { text: "dich", model: null } }]);
    const sizeAt = (iso: string) => cache.sizeOfOlder(cacheCutoff(30, new Date(iso))).entries;
    expect(["2026-11-09T16:59:59Z", "2026-11-09T17:00:00Z", "2026-11-10T16:59:59Z", "2026-11-10T17:00:00Z"].map(sizeAt)).toEqual([0, 1, 1, 2]);
  });

  it("AC-2 dấu xác nhận gồm cả bộ đệm: thêm một đoạn tới hạn thì phải xem lại", async () => {
    await translatedOn(1, "cu");
    const seen = seenNow();
    await translatedOn(2, "cu-2");
    expect(set.enable(30, seen, 7)).toEqual({ kind: "preview_outdated" });
    const seenAgain = seenNow();
    await translatedOn(39, "moi"); // dịch thêm đoạn mới thì dấu vừa xem vẫn đúng
    expect(set.enable(30, seenAgain, 7)).toMatchObject({ kind: "ok", rule: { includesCache: true } });
    expect(cached()).toHaveLength(3); // bật không tự xoá
  });

  it("AC-4 bật từ trước khi có phần này: issue vẫn dọn, bộ đệm thì chưa, tới khi admin xem trước lại", async () => {
    await closedLongAgo("A");
    await translatedOn(1, "cu");
    ruleFrom230();
    expect(await cleanup.run()).toMatchObject({ cleaned: 1, cacheEntries: 0 });
    // Bấm lại cùng số ngày hay nâng số ngày mà không xem trước thì vẫn chưa.
    expect(set.enable(30, null, 8)).toMatchObject({ rule: { includesCache: false }, changed: false });
    expect(set.enable(35, null, 8)).toMatchObject({ rule: { includesCache: false }, changed: true });
    expect([(await cleanup.run())?.cacheEntries, cached()]).toEqual([0, ["cu"]]);
    expect(set.enable(35, "x", 8)).toEqual({ kind: "preview_outdated" });
    expect(set.enable(35, seenNow(35), 8)).toMatchObject({ rule: { afterDays: 35, includesCache: true }, changed: true });
    expect([(await cleanup.run())?.cacheEntries, cached()]).toEqual([1, []]);
    // Đã xem rồi thì nâng tiếp không mất phần này.
    expect(set.enable(60, null, 8)).toMatchObject({ rule: { includesCache: true } });
    expect(set.enable(60, "x", 8)).toMatchObject({ changed: false });
  });

  it("lượt dọn lưu từ bản trước không có số của bộ đệm thì đọc là 0", () => {
    new SqliteSettingStore(db).set("tracking.contentCleanupRun", JSON.stringify({ startedAt: day(1), finishedAt: day(1), cleaned: 2, bytes: 3, unconfirmed: 0, githubFailed: null }));
    expect(store.lastRun()).toEqual({ startedAt: day(1), finishedAt: day(1), cleaned: 2, bytes: 3, cacheEntries: 0, cacheBytes: 0, unconfirmed: 0, githubFailed: null });
  });

  it("AC-5 xoá theo lô; tắt giữa chừng thì phần còn lại được giữ", async () => {
    await translatedOn(1, ...many);
    enable();
    betweenBatches = () => void set.disable();
    expect(await cleanup.run()).toMatchObject({ cacheEntries: CLEANUP_CACHE_BATCH });
    expect(cached()).toHaveLength(3);
    betweenBatches = () => {};
    enable();
    expect([await cleanup.run(), cached()]).toMatchObject([{ cacheEntries: 3 }, []]);
  });

  it("AC-5 nâng số ngày giữa chừng thì lô sau theo số mới; đoạn vừa được dịch lại thì giữ; app tắt thì dừng", async () => {
    await translatedOn(5, ...many);
    enable();
    betweenBatches = () => void set.enable(60, null, 7);
    expect([await cleanup.run(), cached().length]).toMatchObject([{ cacheEntries: CLEANUP_CACHE_BATCH }, 3]);

    betweenBatches = () => {};
    set.disable();
    await translatedOn(5, ...many);
    enable();
    betweenBatches = () => void db.raw.prepare("UPDATE translation SET created_at = ?").run(day(40));
    expect([await cleanup.run(), cached().length]).toMatchObject([{ cacheEntries: CLEANUP_CACHE_BATCH }, 3]);

    await translatedOn(5, ...many);
    betweenBatches = () => {
      cleanup.stop();
      unitOfWork.run = () => { throw new Error("app đang tắt, DB đã đóng"); };
    };
    expect([await cleanup.run(), cached().length]).toEqual([null, 3]);
  });

  it("AC-5 hạ số ngày, hay xác nhận phần bộ đệm, giữa lượt dọn thì lượt đó làm luôn phần mới; dung lượng cộng đủ mọi lô", async () => {
    await closedLongAgo("A", "B");
    await translatedOn(1, ...many);
    await translatedOn(20, "hai-muoi");
    ruleFrom230();
    let step = 0;
    betweenBatches = () => {
      step++;
      if (step === 1) expect(set.enable(30, seenNow(), 7)).toMatchObject({ changed: true });
      if (step === 2) expect(set.enable(14, seenNow(14), 7)).toMatchObject({ changed: true });
    };
    expect([await cleanup.run(), cached()]).toMatchObject([{ cleaned: 2, cacheEntries: many.length + 1, cacheBytes: 4 * (many.length + 1) }, []]);
  });

  it("AC-5 GitHub không trả lời thì bộ đệm vẫn được dọn", async () => {
    await closedLongAgo("A");
    at(41);
    board(1, issue("A", 2, { state: "CLOSED", onBoard: false }));
    await poll();
    await translatedOn(1, "cu");
    github.failNext(1, "network");
    enable();
    expect([await cleanup.run(), cached()]).toMatchObject([{ cleaned: 0, cacheEntries: 1, githubFailed: "network" }, []]);
  });
});
