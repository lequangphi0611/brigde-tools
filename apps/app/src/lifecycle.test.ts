import { describe, expect, it } from "vitest";
import type { EnvironmentReport } from "./tools/translator/contexts/operations/domain/environment-report.ts";
import { createLifecycle, formatListenError } from "./lifecycle.ts";

function setup(opts: { checks?: (options: { shouldLog: () => boolean }) => Promise<unknown>; recover?: () => void; running?: number; fake?: boolean; toast?: { stop: () => Promise<void> }; backup?: boolean; errors?: boolean; speed?: boolean } = {}) {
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
        ...(opts.toast
          ? {
              toastDispatcher: {
                start: () => calls.push("toast.start"),
                stop: () => {
                  calls.push("toast.stop");
                  return opts.toast!.stop().then(() => void calls.push("toast.stopped"));
                },
              },
            }
          : {}),
        scheduler: { start: () => calls.push("scheduler.start"), stop: () => calls.push("scheduler.stop") },
        storage: { close: () => calls.push("db.close") },
        instanceLock: { release: () => calls.push("lock.release") },
        ...(opts.checks ? { checkEnvironment: opts.checks } : {}),
        ...(opts.errors ? { errors: { stop: () => void calls.push("errors.stop") } } : {}),
        ...(opts.speed ? { speed: { start: () => void calls.push("speed.start"), stop: () => void calls.push("speed.stop") } } : {}),
        ...(opts.backup ? { periodicBackup: { start: () => calls.push("backup.start"), stop: () => calls.push("backup.stop") } } : {}),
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

describe("lifecycle: dọn nội dung issue đã đóng (230)", () => {
  it("start sau khi server lên, stop trước khi đóng DB", () => {
    const calls: string[] = [];
    const lifecycle = createLifecycle({
      deps: { contentCleanupLoop: { start: () => calls.push("cleanup.start"), stop: () => calls.push("cleanup.stop") }, storage: { close: () => calls.push("db.close") } },
      log: () => {},
      closeServer: () => {},
      exit: () => {},
    });
    lifecycle.onListening();
    lifecycle.shutdown();
    expect(calls).toEqual(["cleanup.start", "cleanup.stop", "db.close"]);
  });
});

describe("lifecycle: tự log worklog (206)", () => {
  it("start sau khi server lên, stop trước khi đóng DB", () => {
    const calls: string[] = [];
    const lifecycle = createLifecycle({
      deps: { worklogAutoLog: { start: () => calls.push("autoLog.start"), stop: () => calls.push("autoLog.stop") }, storage: { close: () => calls.push("db.close") } },
      log: () => {},
      closeServer: () => {},
      exit: () => {},
    });
    lifecycle.onListening();
    lifecycle.shutdown();
    expect(calls).toEqual(["autoLog.start", "autoLog.stop", "db.close"]);
  });
});

describe("lifecycle (006c AC-9)", () => {
  it("221 AC-10 tắt app: ghi nốt sổ lỗi sau mọi việc nền và server, ngay trước khi đóng DB", () => {
    const { lifecycle, calls } = setup({ errors: true });
    lifecycle.shutdown();
    expect(calls.slice(-5)).toEqual(["server.close", "errors.stop", "db.close", "lock.release", "exit 0"]);
  });

  it("222 AC-8 nhịp đo bật sau mọi việc nền; tắt app thì ghi nốt số đo trước khi đóng DB", () => {
    const { lifecycle, calls } = setup({ backup: true, speed: true, errors: true });
    lifecycle.onListening();
    expect(calls.at(-1)).toBe("speed.start");
    lifecycle.shutdown();
    expect(calls.slice(-6)).toEqual(["server.close", "speed.stop", "errors.stop", "db.close", "lock.release", "exit 0"]);
  });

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
    expect(calls).toEqual(["worker.recover", "[queue] FAIL storage sqlite=5", "worker.stop", "scheduler.stop", "server.close", "db.close", "lock.release", "exit 1"]);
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
    expect(calls).toEqual(["worker.stop", "scheduler.stop", "[queue] STOP running=1", "server.close", "db.close", "lock.release", "exit 0"]);
    lifecycle.shutdown();
    expect(calls).toHaveLength(7);
  });

  it("chế độ fake: onListening không làm gì, shutdown chỉ đóng server và DB", () => {
    const { lifecycle, calls } = setup({ fake: true });
    lifecycle.onListening();
    expect(calls).toEqual([]);
    lifecycle.shutdown();
    expect(calls).toEqual(["server.close", "db.close", "exit 0"]);
  });

  it("052 AC-17: shutdown đóng mọi luồng đẩy trước khi đóng server HTTP", () => {
    const calls: string[] = [];
    const lifecycle = createLifecycle({
      deps: { storage: { close: () => calls.push("db.close") }, pushHub: { closeAll: () => calls.push("push.closeAll") } },
      log: () => {},
      closeServer: () => calls.push("server.close"),
      exit: (c) => calls.push(`exit ${c}`),
    });
    lifecycle.shutdown();
    expect(calls).toEqual(["push.closeAll", "server.close", "db.close", "exit 0"]);
  });

  it("176 AC-12: recover memo dở khi app lên; stop memo đang chạy trước khi đóng DB, lỗi của stop không chặn việc tắt", () => {
    const calls: string[] = [];
    const lifecycle = createLifecycle({
      deps: {
        storage: { close: () => calls.push("db.close") },
        catchupMemos: {
          recover: () => calls.push("memos.recover"),
          stop: () => {
            calls.push("memos.stop");
            throw new Error("x");
          },
        },
      },
      log: () => {},
      closeServer: () => calls.push("server.close"),
      exit: (c) => calls.push(`exit ${c}`),
    });
    lifecycle.onListening();
    lifecycle.shutdown();
    expect(calls).toEqual(["memos.recover", "memos.stop", "server.close", "db.close", "exit 0"]);
  });

  it("onListening sau khi đã shutdown: không làm gì", () => {
    const { lifecycle, calls } = setup();
    lifecycle.shutdown();
    calls.length = 0;
    lifecycle.onListening();
    expect(calls).toEqual([]);
  });

  it("onServerError EADDRINUSE: một dòng FAIL port_in_use, đóng DB, thoát 1, không start gì", () => {
    const { lifecycle, calls, exits } = setup();
    lifecycle.onServerError(Object.assign(new Error("listen EADDRINUSE: 127.0.0.1:4317"), { code: "EADDRINUSE" }), 4317);
    expect(calls).toEqual(["[startup] FAIL port_in_use port=4317", "worker.stop", "scheduler.stop", "server.close", "db.close", "lock.release", "exit 1"]);
    expect(exits).toEqual([1]);
    lifecycle.onListening();
    expect(calls).not.toContain("worker.recover");
  });

  it("formatListenError: lỗi bind khác dùng code, không lộ message", () => {
    expect(formatListenError(Object.assign(new Error("secret"), { code: "EACCES" }), 80)).toBe("[startup] FAIL listen code=EACCES");
    expect(formatListenError(new Error("x"), 80)).toBe("[startup] FAIL listen code=unknown");
  });

  it("AC-4: release ném lỗi thì vẫn thoát; không có instanceLock (fake) vẫn chạy", () => {
    const calls: string[] = [];
    const lifecycle = createLifecycle({
      deps: { storage: { close: () => calls.push("db.close") }, instanceLock: { release: () => { throw new Error("x"); } } },
      log: () => {},
      closeServer: () => {},
      exit: (c) => calls.push(`exit ${c}`),
    });
    lifecycle.shutdown();
    expect(calls).toEqual(["db.close", "exit 0"]);
  });

  it("exit chỉ gọi sau khi drain xong (dòng STOP được flush trước)", () => {
    const calls: string[] = [];
    let release: () => void = () => {};
    const lifecycle = createLifecycle({
      deps: { translationWorker: { recover() {}, start() {}, stop() {}, running: () => 0 }, storage: { close: () => calls.push("db.close") } },
      log: (l) => calls.push(l),
      closeServer: () => calls.push("server.close"),
      exit: (c) => calls.push(`exit ${c}`),
      drain: (done) => {
        calls.push("drain");
        release = done;
      },
    });
    lifecycle.shutdown();
    expect(calls).toEqual(["[queue] STOP running=0", "server.close", "db.close", "drain"]);
    release();
    expect(calls.at(-1)).toBe("exit 0");
  });
});

describe("007 AC-17 thứ tự có bộ gửi toast", () => {
  it("onListening: worker.recover → worker.start → toast.start → scheduler.start", () => {
    const { lifecycle, calls } = setup({ toast: { stop: async () => {} } });
    lifecycle.onListening();
    expect(calls).toEqual(["worker.recover", "worker.start", "toast.start", "scheduler.start"]);
  });

  it("shutdown: worker.stop → scheduler.stop → toast.stop (chờ xong) → STOP → server → DB → khoá → thoát 0", async () => {
    let finishSend: () => void = () => {};
    const { lifecycle, calls, exits } = setup({ toast: { stop: () => new Promise<void>((r) => (finishSend = r)) } });
    lifecycle.shutdown();
    // trong lúc chờ toast.stop, scheduler đã dừng và chưa đóng gì
    expect(calls).toEqual(["worker.stop", "scheduler.stop", "toast.stop"]);
    expect(exits).toEqual([]);
    finishSend();
    await new Promise((r) => setImmediate(r));
    expect(calls).toEqual(["worker.stop", "scheduler.stop", "toast.stop", "toast.stopped", "[queue] STOP running=0", "server.close", "db.close", "lock.release", "exit 0"]);
    lifecycle.shutdown();
    expect(calls).toHaveLength(9);
  });

  it("toast.stop bị từ chối: vẫn đi hết các bước tắt", async () => {
    const { lifecycle, calls } = setup({ toast: { stop: () => Promise.reject(new Error("x")) } });
    lifecycle.shutdown();
    await new Promise((r) => setImmediate(r));
    expect(calls.at(-1)).toBe("exit 0");
    expect(calls).toContain("db.close");
  });

  it("recover lỗi: không toast.start; vẫn gọi toast.stop khi tắt", async () => {
    const { lifecycle, calls } = setup({
      toast: { stop: async () => {} },
      recover: () => {
        throw new Error("x");
      },
    });
    lifecycle.onListening();
    await new Promise((r) => setImmediate(r));
    expect(calls).not.toContain("toast.start");
    expect(calls).toContain("toast.stop");
    expect(calls.at(-1)).toBe("exit 1");
  });
});

describe("lifecycle: kiểm môi trường khi khởi động (009 AC-22)", () => {
  const report: EnvironmentReport = {
    checkedAt: "2026-12-01T03:00:00.000Z",
    github: { status: "fail", reason: "not_authenticated" },
    claudeCli: { status: "ok", version: "secret-version" },
    ai: { provider: "claude-cli" },
  };

  it("gọi run() đúng một lần sau scheduler.start(), không chờ, và không tự in [check] (checkEnvironment lo)", async () => {
    let resolve!: (r: EnvironmentReport) => void;
    const { lifecycle, calls } = setup({ checks: () => (calls.push("check.run"), new Promise((r) => (resolve = r))) });
    lifecycle.onListening();
    expect(calls).toEqual(["worker.recover", "worker.start", "scheduler.start", "check.run"]);
    resolve(report);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls.some((c) => c.startsWith("[check]"))).toBe(false);
    expect(calls.filter((c) => c === "check.run")).toHaveLength(1);
  });

  it("truyền shouldLog: true khi đang chạy, false sau khi shutdown bắt đầu", () => {
    let shouldLog!: () => boolean;
    const { lifecycle } = setup({ checks: (o) => ((shouldLog = o.shouldLog), new Promise(() => undefined)) });
    lifecycle.onListening();
    expect(shouldLog()).toBe(true);
    lifecycle.shutdown();
    expect(shouldLog()).toBe(false);
  });

  it("run() ném lỗi (đồng bộ hoặc reject) không làm thoát app", async () => {
    const a = setup({ checks: () => Promise.reject(new Error("boom")) });
    a.lifecycle.onListening();
    const b = setup({ checks: () => { throw new Error("sync"); } });
    b.lifecycle.onListening();
    await Promise.resolve();
    await Promise.resolve();
    expect(a.exits).toEqual([]);
    expect(b.exits).toEqual([]);
    expect(b.calls).toContain("scheduler.start");
  });

  it("khi recover lỗi (teardown) thì không kiểm", () => {
    const { lifecycle, calls, exits } = setup({ recover: () => { throw new Error("db"); }, checks: () => (calls.push("check.run"), Promise.resolve(report)) });
    lifecycle.onListening();
    expect(calls).not.toContain("check.run");
    expect(exits).toEqual([1]);
  });
});

describe("156 AC-10 lịch sao lưu định kỳ", () => {
  it("start sau poller; stop trước khi đóng storage", () => {
    const { lifecycle, calls } = setup({ backup: true });
    lifecycle.onListening();
    expect(calls).toEqual(["worker.recover", "worker.start", "scheduler.start", "backup.start"]);
    lifecycle.shutdown();
    expect(calls.indexOf("backup.stop")).toBeGreaterThan(-1);
    expect(calls.indexOf("backup.stop")).toBeLessThan(calls.indexOf("db.close"));
  });

  it("đang chờ bộ gửi toast thì lịch đã dừng", () => {
    const { lifecycle, calls } = setup({ backup: true, toast: { stop: () => new Promise<void>(() => {}) } });
    lifecycle.shutdown();
    expect(calls).toContain("backup.stop");
    expect(calls).not.toContain("db.close");
  });
});
