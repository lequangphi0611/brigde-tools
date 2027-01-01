import type { ActiveProject, ConfiguredProjects } from "../application/configured-projects.port.ts";
import type { TrackingRepository } from "../application/tracking-repository.port.ts";

/** `ConfiguredProjects` đọc bảng `tracked_project` (project có `removedAt = null`, theo `seq`). */
export class SqliteConfiguredProjects implements ConfiguredProjects {
  constructor(private readonly repository: Pick<TrackingRepository, "listProjects">) {}

  list(): ActiveProject[] {
    return this.repository.listProjects().map((p) => ({
      id: p.id,
      seq: p.seq,
      owner: p.owner,
      ownerType: p.ownerType,
      number: p.number,
      statusField: p.statusField,
      closedStatuses: p.closedStatuses,
      ...(p.scan.state === "paused" ? { paused: true as const } : {}),
      ...(p.scan.state === "catching_up" ? { catchingUp: true as const } : {}),
      ...(p.scan.resumedAt !== null ? { resumedAt: p.scan.resumedAt } : {}),
      ...(p.baselinedAt === null ? { awaitingBaseline: true as const } : {}),
    }));
  }
}
