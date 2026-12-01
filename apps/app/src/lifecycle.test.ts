import { describe, expect, it } from "vitest";
import { createLifecycle } from "./lifecycle.ts";

function setup(opts: { recover?: () => void; running?: number; fake?: boolean } = {}) {
  const calls: string[] = [];
  const exits: number[] = [];
  const deps = opts.fake
    ? { storage: { close: () => calls.push("db.close") } }
    : {
        translationWorker: {
          recover: () => {
            calls.push("worker.recover");
            opts.recover?.();
          },
          start: () => calls.push("worker.start"),
          stop: () => calls.push("worker.stop"),
          running: () => opts.running ?? 0,
        },
        scheduler: { start: () => calls.push("scheduler.start"), stop: () => calls.push("scheduler.stop") },
        storage: { close: () => calls.push("db.close") },
      };
  const lifecycle = createLifecycle({
    deps,
    log: (l) => calls.push(l),
    closeServer: () => calls.push("server.close"),
    exit: (c) => {
      calls.push(`exit ${c}`);
      exits.push(c);
    },
  });
  return { lifecycle, calls, exits };
}

describe("lifecycle (006c AC-9)", () => {
  it("onListening: worker.recover → worker.start → scheduler.start", () => {
    const { lifecycle, calls } = setup();
    lifecycle.onListening();
    expect(calls).toEqual(["worker.recover", "worker.start", "scheduler.start"]);
  });

  it("recover ném lỗi lưu trữ sqlite 5: in FAIL storage, không start, đóng server + DB, thoát 1", () => {
    const { lifecycle, calls, exits } = setup({
      recover: () => {
        throw Object.assign(new Error("busy"), { code: "ERR_SQLITE_ERROR", errcode: 5 });
      },
    });
    lifecycle.onListening();
    expect(calls).toEqual(["worker.recover", "[queue] FAIL storage sqlite=5", "worker.stop", "scheduler.stop", "server.close", "db.close", "exit 1"]);
    expect(calls).not.toContain("worker.start");
    expect(calls).not.toContain("scheduler.start");
    expect(exits).toEqual([1]);
  });

  it("recover ném lỗi khác: [queue] FAIL internal", () => {
    const { lifecycle, calls } = setup({
      recover: () => {
        throw new Error("x");
      },
    });
    lifecycle.onListening();
    expect(calls).toContain("[queue] FAIL internal");
  });

  it("shutdown khi worker chạy 1 job: stop → stop → STOP running=1 → server → DB → thoát 0; lần hai không làm gì", () => {
    const { lifecycle, calls } = setup({ running: 1 });
    lifecycle.shutdown();
    expect(calls).toEqual(["worker.stop", "scheduler.stop", "[queue] STOP running=1", "server.close", "db.close", "exit 0"]);
    lifecycle.shutdown();
    expect(calls).toHaveLength(6);
  });

  it("chế độ fake: onListening không làm gì, shutdown chỉ đóng server và DB", () => {
    const { lifecycle, calls } = setup({ fake: true });
    lifecycle.onListening();
    expect(calls).toEqual([]);
    lifecycle.shutdown();
    expect(calls).toEqual(["server.close", "db.close", "exit 0"]);
  });
});
