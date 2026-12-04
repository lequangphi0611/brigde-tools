/**
 * Port: process node của app theo dòng lệnh (ADR-0026 cách dừng iii).
 * `find` trả pid của node có dòng lệnh chứa `<installRoot>\releases\` và `\apps\app\src\main.ts`; rỗng nếu không có.
 * `killTree` dừng cứng cả cây (`taskkill /T /F`); idempotent (pid đã chết không lỗi).
 */
export interface AppProcesses {
  find(installRoot: string): Promise<readonly number[]>;
  killTree(pid: number): Promise<void>;
}
