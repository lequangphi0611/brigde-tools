import { formatQueueFailLine, formatQueueStopLine } from "./contexts/translation/application/translate-line.ts";
import { classifyStorageFailure } from "./shared/infrastructure/sqlite/storage-error.ts";

/** Phần của `Deps` mà thủ tục khởi động/tắt cần (khai báo cấu trúc để test bằng deps giả). */
export interface LifecycleDeps {
  readonly translationWorker?: { recover(): void; start(): void; stop(): void; running(): number };
  readonly scheduler?: { start(): void; stop(): void };
  readonly storage: { close(): void };
}

export interface LifecycleOptions {
  readonly deps: LifecycleDeps;
  readonly log: (line: string) => void;
  /** Đóng server HTTP (không còn nhận kết nối mới). */
  readonly closeServer: () => void;
  /** Mặc định `process.exit`; test tiêm vào. */
  readonly exit: (code: number) => void;
}

export interface Lifecycle {
  /** Gọi khi server đã bind cổng: recover → worker.start → scheduler.start. Chế độ fake (không có worker/scheduler): không làm gì. */
  onListening(): void;
  /** Gọi khi nhận `SIGINT`/`SIGTERM`. Lần hai khi đang tắt: không làm gì. */
  shutdown(): void;
}

/**
 * Thứ tự khởi động và tắt của `pnpm start` (006c). Recover chạy SAU khi server bind cổng: bind thành công là "khoá" tạm
 * để instance thứ hai không đưa job đang dịch của instance thứ nhất về `queued` (chưa có cơ chế một instance, 020).
 */
export function createLifecycle(options: LifecycleOptions): Lifecycle {
  const { deps, log, closeServer, exit } = options;
  let shuttingDown = false;

  function teardown(exitCode: number, announceStop: boolean): void {
    if (shuttingDown) return;
    shuttingDown = true;
    const swallow = (fn: () => void) => {
      try {
        fn();
      } catch {
        // tắt phải đi hết các bước
      }
    };
    swallow(() => deps.translationWorker?.stop());
    swallow(() => deps.scheduler?.stop());
    if (announceStop && deps.translationWorker) swallow(() => log(formatQueueStopLine({ running: deps.translationWorker!.running() })));
    swallow(closeServer);
    swallow(() => deps.storage.close());
    exit(exitCode);
  }

  return {
    onListening() {
      const worker = deps.translationWorker;
      if (worker) {
        try {
          worker.recover(); // in `[queue] START …`
        } catch (e) {
          const storage = classifyStorageFailure(e);
          log(formatQueueFailLine(storage ? { kind: "storage", ...(storage.sqliteCode !== undefined ? { sqliteCode: storage.sqliteCode } : {}) } : { kind: "internal" }));
          // Chạy poller mà không có worker thì job chất đống không ai dịch → không start gì cả.
          teardown(1, false);
          return;
        }
        worker.start();
      }
      deps.scheduler?.start();
    },
    shutdown() {
      teardown(0, true);
    },
  };
}
