import type { AllowedWorkspace } from "../domain/allowed-workspace.ts";

/** Kho workspace được phép (173). Đồng bộ (`node:sqlite`); luật của tên, host và số lượng do domain kiểm trước khi ghi. */
export interface AllowedWorkspaceRepository {
  /** Theo thứ tự thêm. */
  list(): readonly AllowedWorkspace[];
  /** Id tăng dần, không bao giờ cấp lại id đã xoá (174 gắn token theo id). */
  add(workspace: Omit<AllowedWorkspace, "id">, by: number): number;
  /** `false` khi không có workspace đó. */
  remove(id: number): boolean;
}
