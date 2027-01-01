import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { resumeScan } from "../domain/board-scan.ts";
import { sameCloseRule } from "../domain/close-rule.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { defaultRestricted } from "../domain/self-grant.ts";
import type { PollProjectConfig } from "./poll-cycle.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export interface SyncResult {
  readonly active: number;
  /** Project mới thêm + project đã bỏ được theo dõi lại. */
  readonly added: number;
  readonly updated: number;
  readonly removed: number;
}

/**
 * Đồng bộ cấu hình vào bảng project (013a, ADR-0021), một `UnitOfWork`. Chỉ đụng hàng `source = 'config'`
 * (và hàng `app` trùng một phần tử cấu hình, chuyển sang `config`). Không xoá dữ liệu nào. (119, D-1) Hàng `config` mới không hạn chế;
 * cập nhật, chiếm hàng `app`, theo dõi lại thì giữ cờ "board hạn chế" đang có.
 */
export class SyncConfiguredProjects {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork; clock: Clock }) {}

  run(configured: readonly PollProjectConfig[]): SyncResult {
    const { repository, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => {
      const at = clock.now().toISOString();
      const rows = new Map(repository.listAllProjects().map((p) => [p.id, p]));
      const wanted = new Set<string>();
      let added = 0;
      let updated = 0;
      let removed = 0;
      for (const c of configured) {
        const id = trackedProjectId(c);
        if (wanted.has(id)) continue;
        wanted.add(id);
        const rule = { statusField: c.statusField, closedStatuses: [...c.closedStatuses] };
        const row = rows.get(id);
        if (!row) {
          repository.insertProject({ id, owner: c.owner, ownerType: c.ownerType, number: c.number, ...rule, source: "config", addedBy: null, restricted: defaultRestricted("config_new") });
          added++;
        } else if (row.removedAt !== null) {
          repository.reactivateProject(id, { ...rule, source: "config" });
          if (row.scan.state !== "on") repository.saveBoardScan(id, resumeScan(row.scan, at)); // 018: bị bỏ lúc đang tạm dừng
          added++;
        } else if (!sameCloseRule(row, rule) || row.source !== "config") {
          repository.updateProjectConfig(id, { ...rule, source: "config" });
          updated++;
        }
      }
      for (const row of rows.values()) {
        if (row.source === "config" && row.removedAt === null && !wanted.has(row.id)) {
          repository.removeProject(row.id, at);
          removed++;
        }
      }
      return { active: repository.listProjects().length, added, updated, removed };
    });
  }
}
