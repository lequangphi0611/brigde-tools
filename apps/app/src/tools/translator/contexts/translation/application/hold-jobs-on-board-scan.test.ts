import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { ContentChangeReason } from "../../../shared/events/tracking-events.ts";
import { contentTranslationStatus } from "../domain/content-translation-status.ts";
import { translateNowSelection } from "../domain/translate-now-selection.ts";
import { SqliteTranslationJobRepository } from "../infrastructure/sqlite-translation-job-repository.ts";
import { HoldJobsOnBoardScan } from "./hold-jobs-on-board-scan.ts";

const T = (n: number) => `2026-12-01T0${n}:00:00.000Z`;
let jobs: SqliteTranslationJobRepository;
let hold: HoldJobsOnBoardScan;
const add = (issueId: string, reason: ContentChangeReason = "new_issue", at = T(1), content = "body") => jobs.enqueue({ projectId: "p", issueId, contentIds: [`${content}:${issueId}`], reason, occurredAt: at });
const ask = (issueId: string, at = T(3)) => jobs.requestTranslation({ projectId: "p", issueId, contentIds: [`body:${issueId}`], occurredAt: at, requester: { userId: 1, keyRule: "app" } });
const pause = (...issueIds: string[]) => hold.paused({ type: "BoardScanPaused", projectId: "p", issueIds, occurredAt: T(2) });
const scanned = (at: string, ...issueIds: string[]) => hold.scannedAgain({ type: "IssuesScannedAgain", projectId: "p", issueIds, occurredAt: at });
const of = (issueId: string) => jobs.listJobsForIssue(issueId);
const reasons = (issueId: string) => of(issueId).flatMap((j) => j.items.map((i) => `${i.contentId}=${i.reason}`));

beforeEach(() => {
  jobs = new SqliteTranslationJobRepository(openAppStorage({ path: ":memory:" }));
  hold = new HoldJobsOnBoardScan(jobs);
});

describe("giữ job (018 AC-3)", () => {
  it("job đang giữ không được lấy và không nằm trong số đếm, thời gian chờ, danh sách nào", () => {
    add("A");
    add("B", "new_issue", T(2));
    pause("A", "khong-co");
    pause("A");
    expect(jobs.counts()).toEqual({ queued: 1, running: 0, failed: 0 });
    expect([jobs.countQueued(T(5)), jobs.readyIssueIds(T(5)), jobs.longestWaitingSince(T(5))]).toEqual([{ ready: 1, later: 0 }, ["B"], T(2)]);
    const queue = jobs.listQueue();
    expect([queue.waiting.map((j) => j.issueId), queue.held]).toEqual([["B"], 1]);
    expect(jobs.claimNext(T(5))?.issueId).toBe("B");
    expect(jobs.claimNext(T(5))).toBeUndefined();
  });

  it("job hẹn giờ đang giữ không đánh thức worker", () => {
    add("A");
    jobs.reschedule(jobs.claimNext(T(1))!.id, { attempts: 1, nextAttemptAt: T(4), lastError: "timeout" }, T(1));
    pause("A");
    expect(jobs.earliestNextAttemptAt(T(2))).toBeUndefined();
  });

  it("job đang dịch: xong thì thôi, lỗi thì về chờ mà vẫn giữ, kể cả qua khởi động lại", () => {
    add("A");
    add("B");
    const [a, b] = [jobs.claimNext(T(1))!, jobs.claimNext(T(1))!];
    pause("A", "B");
    expect(jobs.counts().running).toBe(2);
    jobs.reschedule(a.id, { attempts: 1, nextAttemptAt: T(3), lastError: "timeout" }, T(2));
    jobs.recover(T(2), 3);
    expect([of("A")[0], of("B")[0]]).toMatchObject([{ status: "queued", held: true }, { id: b.id, status: "queued", held: true }]);
    expect(jobs.claimNext(T(5))).toBeUndefined();
  });

  it("job có người bấm Dịch ngay thì không giữ; bấm sau khi giữ thì thả ngay, mục còn lại thành dịch bù", () => {
    add("A");
    ask("A", T(1));
    add("B");
    add("B", "new_issue", T(1), "title");
    pause("A", "B");
    expect([of("A")[0]!.held, of("B")[0]!.held]).toEqual([undefined, true]);
    ask("B");
    expect([of("B")[0]!.held, reasons("B")]).toEqual([undefined, ["body:B=requested", "title:B=catch_up"]]);
    expect(of("B")[0]).toMatchObject({ priority: 2, waitingSince: T(3) });
  });

  it("trang issue coi nội dung đang giữ là chưa dịch, và Dịch ngay chọn được nó", () => {
    add("A");
    pause("A");
    const content = { contentId: "body:A", hash: "h", text: "x" };
    expect(contentTranslationStatus(content, undefined, of("A"))).toEqual({ translation: null, job: null });
    expect(translateNowSelection([content], [], of("A"))).toEqual(["body:A"]);
  });
});

describe("thả job (018 AC-4, AC-6)", () => {
  it("mục thành dịch bù, thời gian chờ tính lại, giữ giờ hẹn thử lại; issue khác vẫn giữ", () => {
    add("A");
    add("B");
    jobs.reschedule(jobs.claimNext(T(1))!.id, { attempts: 1, nextAttemptAt: T(6), lastError: "timeout" }, T(1));
    add("C");
    pause("A", "B", "C");
    scanned(T(4), "A", "B");
    expect([reasons("A"), reasons("B"), of("C")[0]!.held]).toEqual([["body:A=catch_up"], ["body:B=catch_up"], true]);
    expect([of("A")[0], of("B")[0]]).toMatchObject([{ waitingSince: T(6), nextAttemptAt: T(6) }, { waitingSince: T(4), priority: -1 }]);
  });

  it("dịch bù đứng sau mọi việc khác, kể cả việc tới sau", () => {
    add("A", "catch_up");
    add("B", "edited", T(2));
    add("C", "new_comment", T(3));
    expect([1, 2, 3].map(() => jobs.claimNext(T(5))?.issueId)).toEqual(["C", "B", "A"]);
  });

  it("có thay đổi mới ở nội dung đang chờ dịch bù thì lý do mới thắng; nội dung đang giữ gặp thay đổi thì thả", () => {
    add("A", "catch_up");
    add("A", "edited", T(2));
    expect(reasons("A")).toEqual(["body:A=edited"]);
    add("B");
    pause("B");
    add("B", "new_comment", T(3), "comment");
    expect([of("B")[0]!.held, reasons("B")]).toEqual([undefined, ["body:B=catch_up", "comment:B=new_comment"]]);
  });

  it("job lỗi từ trước lúc dừng: dịch lại sau khi quét lại thì không báo là issue mới", () => {
    add("A");
    jobs.fail(jobs.claimNext(T(1))!.id, "timeout", T(1));
    pause("A");
    expect([jobs.counts().failed, jobs.listQueue().held]).toEqual([1, 0]);
    add("A", "catch_up", T(4), "comment");
    expect([of("A")[0]!.status, reasons("A")]).toEqual(["queued", ["body:A=catch_up", "comment:A=catch_up"]]);
    add("B");
    jobs.fail(jobs.claimNext(T(1))!.id, "timeout", T(1));
    pause("B");
    expect(jobs.retryFailed(of("B")[0]!.id, T(4), { userId: 1, keyRule: "app" })).toBe("ok");
    expect([of("B")[0]!.held, reasons("B")]).toEqual([undefined, ["body:B=catch_up"]]);
  });

  it("job đang dịch theo yêu cầu bị lỗi, gộp vào job đang giữ của issue thì job đó được thả", () => {
    ask("A", T(1));
    const running = jobs.claimNext(T(1))!;
    add("A", "new_comment", T(1), "comment");
    pause("A");
    expect(of("A").map((j) => [j.status, j.held])).toEqual([["running", undefined], ["queued", true]]);
    jobs.reschedule(running.id, { attempts: 1, nextAttemptAt: T(3), lastError: "timeout" }, T(2));
    expect([of("A")[0]!.held, reasons("A")]).toEqual([undefined, ["comment:A=catch_up", "body:A=requested"]]);
  });
});
