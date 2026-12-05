import type { TaskDefinition } from "./domain/task-definition.ts";

export type TaskState = "missing" | "ready" | "running" | "disabled";

export interface TaskInfo {
  readonly state: TaskState;
  /** ISO UTC của lần chạy cuối; null = chưa chạy lần nào hoặc không đọc được. */
  readonly lastRunAt: string | null;
  /** `LastTaskResult` (có thể âm nếu là HRESULT int32); null = chưa có. */
  readonly lastResult: number | null;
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
 * Port: Task Scheduler của Windows (adapter thật: PowerShell `ScheduledTasks`, ADR-0026).
 * `query` không ném khi task không có (trả `state: "missing"`). Các lệnh còn lại ném `TaskSchedulerError` khi bị từ chối.
 * `end` và `unregister` idempotent (task không chạy / không có → không lỗi).
 */
export interface TaskScheduler {
  query(name: string): Promise<TaskInfo>;
  register(definition: TaskDefinition): Promise<void>;
  run(name: string): Promise<void>;
  end(name: string): Promise<void>;
  unregister(name: string): Promise<void>;
}
