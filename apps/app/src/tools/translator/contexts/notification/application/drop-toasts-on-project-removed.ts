import type { ProjectRemoved } from "../../../shared/events/tracking-events.ts";
import type { ToastRepository } from "./toast-repository.port.ts";

/**
 * Handler của `ProjectRemoved` (120a, ADR-0056 QĐ 2, ADR-0011): xoá hàng `toast` của các issue bị xoá khi gỡ board. Đồng bộ, trong
 * transaction của `RemoveProject`; chỉ ghi DB. Lỗi ném ra → rollback cả việc gỡ.
 */
export class DropToastsOnProjectRemoved {
  constructor(private readonly repository: ToastRepository) {}

  handle = (event: ProjectRemoved): void => {
    this.repository.deleteForIssues(event.purgedIssueIds);
  };
}
