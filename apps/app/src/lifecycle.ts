import { formatQueueFailLine, formatQueueStopLine } from "./tools/translator/contexts/translation/application/translate-line.ts";
import { classifyStorageFailure } from "./shared/infrastructure/sqlite/storage-error.ts";

/** Phần của `Deps` mà thủ tục khởi động/tắt cần (khai báo cấu trúc để test bằng deps giả). */
export interface LifecycleDeps {
  readonly translationWorker?: { recover(): void; start(): void; stop(): void; running(): number };
  /** Bộ gửi toast (007, chỉ nhánh thật): `start` sau worker, `stop` chờ lần gửi đang chạy xong trước khi đóng DB. */
  readonly toastDispatcher?: { start(): void; stop(): Promise<void> };
  readonly scheduler?: { start(): void; stop(): void };
  /** Bản sao định kỳ (156, chỉ nhánh thật): `start` sau poller, `stop` trước khi đóng storage (lượt chép đồng bộ nên không dở dang). */
  readonly periodicBackup?: { start(): void; stop(): void };
  /** Memo Slack Catchup chạy nền (176): `recover` đánh dấu gián đoạn memo dở của lần chạy trước, `stop` dừng memo đang chạy trước khi đóng DB. */
  readonly catchupMemos?: { recover(): void; stop(): void };
  /** Dọn nội dung issue đã đóng (230, chỉ nhánh thật): `start` sau poller; `stop` trước khi đóng DB, lượt đang chạy không mở transaction nào nữa. */
  readonly contentCleanupLoop?: { start(): void; stop(): void };
  /** Tự log worklog tới giờ hẹn (206, chỉ nhánh thật): `start` cuối cùng, `stop` trước khi đóng DB; dòng đang gửi dở thành chưa rõ ở lần chạy sau. */
  readonly worklogAutoLog?: { start(): void; stop(): void };
  /** Kiểm môi trường (009, chỉ nhánh thật): chạy một lần sau `scheduler.start()`, không chờ. Việc in `[check]` do `checkEnvironment` lo (một chỗ); lifecycle chỉ truyền `shouldLog` để không in sau khi bắt đầu tắt. */
  readonly checkEnvironment?: (options: { shouldLog: () => boolean }) => Promise<unknown>;
  /** Trạm đẩy (052): đóng mọi luồng SSE trước khi đóng server HTTP để `server.close()` không chờ treo. */
  readonly pushHub?: { closeAll(): void };
  /** Sổ lỗi của app (221): `stop` ghi nốt lỗi vừa xảy ra, ngay trước khi đóng DB. */
  readonly errors?: { stop(): void };
  /** Nhịp đo tốc độ và máy (222): `start` sau memo, `stop` ghi nốt số đang gộp trong RAM, trước khi đóng DB. Ở app fake thì `start` không làm gì. */
  readonly speed?: { start(): void; stop(): void };
  readonly storage: { close(): void };
  /** Khoá một instance (007a, chỉ nhánh thật); nhả sau khi đóng DB. */
  readonly instanceLock?: { release(): void };
}

export interface LifecycleOptions {
  readonly deps: LifecycleDeps;
  readonly log: (line: string) => void;
  /** Đóng server HTTP (không còn nhận kết nối mới). */
  readonly closeServer: () => void;
  /** Mặc định `process.exit`; test tiêm vào. */
  readonly exit: (code: number) => void;
  /** Chờ các dòng log đã ghi được flush rồi mới gọi `done` (console Windows ghi bất đồng bộ). Mặc định gọi ngay; main.ts tiêm bản chờ stdout/stderr. */
  readonly drain?: (done: () => void) => void;
}

/** Dòng lỗi bind cổng: `EADDRINUSE` → `port_in_use`, lỗi khác → `listen code=<code>`. Không chứa message/stack. */
export function formatListenError(error: unknown, port: number): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "EADDRINUSE") return `[startup] FAIL port_in_use port=${port}`;
  return `[startup] FAIL listen code=${typeof code === "string" ? code : "unknown"}`;
}

export interface Lifecycle {
  /** Gọi khi server đã bind cổng: recover → worker.start → toastDispatcher.start → scheduler.start → periodicBackup.start → contentCleanupLoop.start → catchupMemos.recover → speed.start → worklogAutoLog.start → kiểm môi trường (không chờ). Chế độ fake (không có worker/scheduler): không làm gì. */
  onListening(): void;
  /** Gọi khi server lỗi bind cổng: in một dòng FAIL, đóng DB, thoát 1; không recover/worker/scheduler. */
  onServerError(error: unknown, port: number): void;
  /** Gọi khi nhận `SIGINT`/`SIGTERM`. Lần hai khi đang tắt: không làm gì. */
  shutdown(): void;
}

/**
 * Thứ tự khởi động và tắt của `pnpm start` (006c). Recover chạy SAU khi server bind cổng: bind thành công là "khoá" tạm
 * làm lớp khoá thứ hai; lớp thứ nhất là khoá theo dataDir lấy trong `startup()` (007a, ADR-0015).
 */
export function createLifecycle(options: LifecycleOptions): Lifecycle {
  const { deps, log, closeServer, exit } = options;
  const drain = options.drain ?? ((done: () => void) => done());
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
    const finish = () => {
      if (announceStop && deps.translationWorker) swallow(() => log(formatQueueStopLine({ running: deps.translationWorker!.running() })));
      swallow(() => deps.pushHub?.closeAll());
      swallow(closeServer);
      swallow(() => deps.speed?.stop());
      swallow(() => deps.errors?.stop());
      swallow(() => deps.storage.close());
      swallow(() => deps.instanceLock?.release());
      drain(() => exit(exitCode));
    };
    swallow(() => deps.translationWorker?.stop());
    // Dừng poller ngay (đồng bộ) để không còn chu kỳ nào bị `storage.close()` cắt ngang trong lúc chờ toast.
    swallow(() => deps.scheduler?.stop());
    swallow(() => deps.periodicBackup?.stop());
    swallow(() => deps.contentCleanupLoop?.stop());
    swallow(() => deps.catchupMemos?.stop());
    swallow(() => deps.worklogAutoLog?.stop());
    // Chờ lần gửi toast đang chạy xong (tối đa timeout gửi) trước khi đóng DB; không có bộ gửi thì đi tiếp đồng bộ.
    let stopping: Promise<void> | undefined;
    swallow(() => {
      stopping = deps.toastDispatcher?.stop();
    });
    if (stopping) void stopping.catch(() => undefined).then(finish);
    else finish();
  }

  /** Kiểm một lần, không chờ; lỗi (kể cả đồng bộ) không dừng app. */
  function startEnvironmentCheck(): void {
    const check = deps.checkEnvironment;
    if (!check) return;
    try {
      void check({ shouldLog: () => !shuttingDown }).catch(() => undefined);
    } catch {
      // không làm thoát app
    }
  }

  return {
    onListening() {
      if (shuttingDown) return;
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
      deps.toastDispatcher?.start();
      deps.scheduler?.start();
      deps.periodicBackup?.start();
      deps.contentCleanupLoop?.start();
      deps.catchupMemos?.recover();
      deps.speed?.start();
      deps.worklogAutoLog?.start();
      startEnvironmentCheck();
    },
    onServerError(error, port) {
      if (shuttingDown) return;
      try {
        log(formatListenError(error, port));
      } catch {
        // vẫn phải thoát
      }
      teardown(1, false);
    },
    shutdown() {
      teardown(0, true);
    },
  };
}
