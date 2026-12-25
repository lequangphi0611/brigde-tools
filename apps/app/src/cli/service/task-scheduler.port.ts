import type { LaunchAgentDefinition } from "./domain/launch-agent.ts";
import type { TaskDefinition } from "./domain/task-definition.ts";

export type TaskState = "missing" | "ready" | "running" | "disabled";

export interface TaskInfo {
  readonly state: TaskState;
  /** ISO UTC của lần chạy cuối; null = chưa chạy lần nào hoặc không đọc được. */
  readonly lastRunAt: string | null;
  /** `LastTaskResult` (có thể âm nếu là HRESULT int32); null = chưa có. */
  readonly lastResult: number | null;
  /** Đã cài nhưng hệ điều hành không cho biết giờ chạy cuối (launchd, 179). */
  readonly lastRunUnknown?: boolean;
}

/** Lỗi Task Scheduler đã phân loại thành mã ngắn (vd `access_denied`, hex HRESULT); không chứa đường dẫn. */
export class TaskSchedulerError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`task_scheduler:${code}`);
    this.name = "TaskSchedulerError";
    this.code = code;
  }
}

/**
 * Port: tác vụ chạy nền (Windows: PowerShell `ScheduledTasks`, ADR-0026; macOS: LaunchAgent qua `launchctl`, ADR-0075).
 * `query` không ném khi task không có (trả `state: "missing"`). Các lệnh còn lại ném `TaskSchedulerError` khi bị từ chối.
 * `end` và `unregister` idempotent (task không chạy / không có → không lỗi).
 */
export interface TaskScheduler {
  query(name: string): Promise<TaskInfo>;
  /** Nhận sai loại định nghĩa của nền tảng thì ném `bad_definition`. */
  register(definition: TaskDefinition | LaunchAgentDefinition): Promise<void>;
  /** Kiểm trước khi ghi gì (179): mã lỗi hoặc null. Không cài đặt = null. */
  preflight?(): Promise<string | null>;
  run(name: string): Promise<void>;
  end(name: string): Promise<void>;
  unregister(name: string): Promise<void>;
  /** (183) Tắt mà không gỡ: không tự chạy lúc đăng nhập, bật lại là dùng được. Chỉ Windows cài đặt. */
  disable?(name: string): Promise<void>;
}
