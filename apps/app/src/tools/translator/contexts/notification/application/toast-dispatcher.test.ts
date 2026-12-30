import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { classifyStorageFailure } from "../../../../../shared/infrastructure/sqlite/storage-error.ts";
import { ToastFailure, type Notifier, type Toast } from "../../../shared/ports/notifier.port.ts";
import { ControllableClock } from "../../../../../shared/testing/controllable-clock.ts";
import { SqliteToastRepository } from "../infrastructure/sqlite-toast-repository.ts";
import type { ToastContent, ToastContentReader } from "./toast-content-reader.port.ts";
import { ToastDispatcher } from "./toast-dispatcher.ts";

/** Notifier điều khiển được: ghi lại lời gọi, giữ tới khi test thả, nạp lỗi. */
class Probe implements Notifier {
  sent: Toast[] = [];
  hold = false;
  waiting: Array<() => void> = [];
  active = 0;
  maxActive = 0;
  failures: unknown[] = [];
  async notify(toast: Toast): Promise<void> {
    this.sent.push(toast);
    this.active++;
    this.maxActive = Math.max(this.maxActive, this.active);
    try {
      if (this.hold) await new Promise<void>((resolve) => this.waiting.push(resolve));
      const failure = this.failures.shift();
      if (failure) throw failure;
    } finally {
      this.active--;
    }
  }
  release() {
    this.waiting.shift()?.();
  }
}

class FakeReader implements ToastContentReader {
  contents = new Map<string, ToastContent | undefined>();
  default: ToastContent | undefined = { titleVi: "[vi] tiêu đề", projectTitle: "Fake Project" };
  read(_projectId: string, issueId: string) {
    return this.contents.has(issueId) ? this.contents.get(issueId) : this.default;
  }
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

let db: Database;
let repo: SqliteToastRepository;
let probe: Probe;
let reader: FakeReader;
let logs: string[];
let dispatcher: ToastDispatcher;
const clock = new ControllableClock();

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  repo = new SqliteToastRepository(db);
  probe = new Probe();
  reader = new FakeReader();
  logs = [];
  clock.reset();
  dispatcher = new ToastDispatcher({
    repository: repo, reader, notifier: probe, unitOfWork: new SqliteUnitOfWork(db), clock, baseUrl: "http://localhost:4317",
    log: (l) => logs.push(l), classifyStorageError: classifyStorageFailure, elapsedClock: () => 0,
  });
});

const insert = (issueId: string, status: string, createdAt = "2026-01-01T00:00:00.000Z") =>
  db.raw.prepare("INSERT INTO toast (project_id, issue_id, kind, status, created_at, updated_at) VALUES ('p', ?, 'new_issue', ?, ?, ?)").run(issueId, status, createdAt, createdAt);
const status = (issueId: string) => db.raw.prepare("SELECT status, last_error FROM toast WHERE issue_id = ?").get(issueId);

describe("221 báo toast hỏng", () => {
  it("gửi hỏng: một lỗi hệ thống không của ai, kèm mã lý do; gửi được thì không báo", async () => {
    const reported: unknown[] = [];
    const reporting = (over: Partial<ConstructorParameters<typeof ToastDispatcher>[0]> = {}) =>
      new ToastDispatcher({
        repository: repo, reader, notifier: probe, unitOfWork: new SqliteUnitOfWork(db), clock, baseUrl: "http://localhost:4317",
        log: () => {}, classifyStorageError: classifyStorageFailure, errors: { report: (e) => void reported.push(e) }, ...over,
      });
    insert("A", "pending");
    await reporting().drain();
    expect(reported).toEqual([]);
    insert("B", "pending");
    await reporting({ reader: { read: () => undefined } }).drain();
    expect(reported).toEqual([{ kind: "system", tool: "translator", code: "toast_failed", detail: "content_missing", source: "toast", userId: null }]);
  });
});

describe("AC-9 khởi động: gửi pending, không gửi lại sending", () => {
  it("A pending gửi một lần, B sending -> failed interrupted, C sent / D failed không đổi", async () => {
    insert("A", "pending");
    insert("B", "sending");
    insert("C", "sent");
    insert("D", "failed");
    dispatcher.start();
    expect(logs).toEqual(["[toast] START pending=1 interrupted=1"]);
    await flush();
    expect(probe.sent).toHaveLength(1);
    expect(probe.sent[0]).toMatchObject({ title: "[vi] tiêu đề", body: "Issue mới · Fake Project", openUrl: "http://localhost:4317/issues/A" });
    expect(status("A")).toMatchObject({ status: "sent" });
    expect(status("B")).toMatchObject({ status: "failed", last_error: "interrupted" });
    expect(status("C")).toMatchObject({ status: "sent" });
    expect(status("D")).toMatchObject({ status: "failed" });
    expect(logs).toEqual(["[toast] START pending=1 interrupted=1", "[toast] OK kind=new_issue ms=0"]);
    dispatcher.stop();
  });
});

describe("AC-10 tuần tự, nudge gộp, stop", () => {
  it("5 nudge, 3 hàng: tối đa 1 notify đang chạy, đúng thứ tự created_at", async () => {
    insert("C", "pending", "2026-01-01T00:00:03.000Z");
    insert("A", "pending", "2026-01-01T00:00:01.000Z");
    insert("B", "pending", "2026-01-01T00:00:02.000Z");
    probe.hold = true;
    dispatcher.start();
    for (let i = 0; i < 5; i++) dispatcher.nudge();
    await flush();
    expect(probe.sent).toHaveLength(1);
    for (let i = 0; i < 3; i++) {
      probe.release();
      await flush();
    }
    expect(probe.sent.map((t) => t.openUrl.split("/").pop())).toEqual(["A", "B", "C"]);
    expect(probe.maxActive).toBe(1);
    expect(repo.countPending()).toBe(0);
    dispatcher.stop();
  });

  it("stop khi đang gửi hàng hai: hàng ba vẫn pending, hàng hai giữ sending; nudge sau stop không làm gì", async () => {
    insert("A", "pending", "2026-01-01T00:00:01.000Z");
    insert("B", "pending", "2026-01-01T00:00:02.000Z");
    insert("C", "pending", "2026-01-01T00:00:03.000Z");
    probe.hold = true;
    dispatcher.start();
    await flush();
    probe.release();
    await flush();
    expect(status("B")).toMatchObject({ status: "sending" });
    dispatcher.stop();
    expect(status("C")).toMatchObject({ status: "pending" });
    probe.release();
    await flush();
    dispatcher.nudge();
    await flush();
    expect(probe.sent).toHaveLength(2);
    expect(status("C")).toMatchObject({ status: "pending" });
  });

  it("stop() trả Promise chờ lần gửi đang chạy xong (đã markSent) rồi mới resolve", async () => {
    insert("A", "pending", "2026-01-01T00:00:01.000Z");
    insert("B", "pending", "2026-01-01T00:00:02.000Z");
    probe.hold = true;
    dispatcher.start();
    await flush();
    let stopped = false;
    const stopping = dispatcher.stop().then(() => (stopped = true));
    await flush();
    expect(stopped).toBe(false);
    probe.release();
    await stopping;
    expect(status("A")).toMatchObject({ status: "sent" });
    expect(status("B")).toMatchObject({ status: "pending" });
    expect(probe.sent).toHaveLength(1);
  });

  it("stop() không chờ quá stopTimeoutMs khi notifier treo", async () => {
    const hung = new ToastDispatcher({
      repository: repo, reader, notifier: probe, unitOfWork: new SqliteUnitOfWork(db), clock, baseUrl: "http://localhost:4317",
      log: () => {}, classifyStorageError: classifyStorageFailure, elapsedClock: () => 0, stopTimeoutMs: 50,
    });
    insert("A", "pending");
    probe.hold = true;
    hung.start();
    await flush();
    await hung.stop();
    expect(status("A")).toMatchObject({ status: "sending" });
    probe.release();
    await flush();
  });

  it("stop() không có lần gửi nào: resolve ngay, gọi nhiều lần được", async () => {
    await dispatcher.stop();
    await dispatcher.stop();
  });

  it("nudge trước start không làm gì; drain không cần start", async () => {
    insert("A", "pending");
    dispatcher.nudge();
    await flush();
    expect(probe.sent).toHaveLength(0);
    expect(await dispatcher.drain()).toBe(1);
    expect(probe.sent).toHaveLength(1);
    expect(logs).toEqual(["[toast] OK kind=new_issue ms=0"]);
  });

  it("drain chờ lần gửi đang chạy, không gửi song song", async () => {
    insert("A", "pending", "2026-01-01T00:00:01.000Z");
    insert("B", "pending", "2026-01-01T00:00:02.000Z");
    probe.hold = true;
    dispatcher.start();
    await flush();
    const drained = dispatcher.drain();
    await flush();
    expect(probe.active).toBe(1);
    probe.release();
    await flush();
    probe.release();
    await drained;
    expect(probe.maxActive).toBe(1);
    expect(probe.sent).toHaveLength(2);
    dispatcher.stop();
  });
});

describe("AC-11 gửi lỗi: failed, không thử lại", () => {
  it.each([
    [new ToastFailure("timeout"), "timeout", "[toast] FAIL kind=new_issue reason=timeout"],
    [new ToastFailure("process_failed", 1), "process_failed", "[toast] FAIL kind=new_issue reason=process_failed code=1"],
    [new Error("boom với nội dung bí mật"), "internal", "[toast] FAIL kind=new_issue reason=internal"],
  ])("%s", async (failure, code, line) => {
    insert("A", "pending");
    probe.failures.push(failure);
    await dispatcher.drain();
    expect(status("A")).toMatchObject({ status: "failed", last_error: code });
    expect(logs).toEqual([line]);
    await dispatcher.drain();
    expect(probe.sent).toHaveLength(1);
    expect(logs.join("\n")).not.toContain("bí mật");
  });
});

describe("AC-12 thiếu title tiếng Việt", () => {
  it.each([["titleVi null", { titleVi: null, projectTitle: "P" } as ToastContent | undefined], ["issue không còn", undefined]])("%s", async (_name, content) => {
    insert("X", "pending");
    reader.contents.set("X", content);
    await dispatcher.drain();
    expect(probe.sent).toHaveLength(0);
    expect(status("X")).toMatchObject({ status: "failed", last_error: "content_missing" });
    expect(logs).toEqual(["[toast] FAIL kind=new_issue reason=content_missing"]);
  });
});

describe("lỗi lưu trữ và reader", () => {
  it("reader ném lỗi -> failed internal, không văng ra ngoài", async () => {
    insert("A", "pending");
    reader.read = () => {
      throw new Error("x");
    };
    await expect(dispatcher.drain()).resolves.toBe(1);
    expect(status("A")).toMatchObject({ status: "failed", last_error: "internal" });
  });

  it("DB lỗi khi lấy hàng -> in [toast] FAIL storage, drain không ném", async () => {
    const closed = openAppStorage({ path: ":memory:" });
    const d = new ToastDispatcher({
      repository: new SqliteToastRepository(closed), reader, notifier: probe, unitOfWork: new SqliteUnitOfWork(closed), clock,
      baseUrl: "http://localhost:4317", log: (l) => logs.push(l), classifyStorageError: classifyStorageFailure,
    });
    closed.close();
    await expect(d.drain()).resolves.toBe(0);
    expect(logs[0]).toMatch(/^\[toast\] FAIL storage( sqlite=\d+)?$/);
  });
});
