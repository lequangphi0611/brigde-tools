import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { ViewerId } from "../../../../../shared/viewer.ts";
import type { ProjectActivitySeen } from "./project-activity-seen.port.ts";

export type AdvanceProjectActivitySeenResult = { readonly kind: "ok"; readonly seenUpTo: string } | { readonly kind: "in_future" };

/**
 * Lưu mốc đã xem màn project của người xem (120a, D-7, D-8 `PUT /api/projects/manage/seen`): `upTo` (ISO, đã kiểm cú pháp) sau
 * `Clock.now()` → `in_future` (không ghi); còn lại chuẩn hoá về ISO UTC và lưu chỉ tiến (`max(cũ, upTo)`), trả mốc sau khi ghi.
 * Một câu lệnh, không event, không log.
 */
export class AdvanceProjectActivitySeen {
  constructor(private readonly deps: { readonly seen: ProjectActivitySeen; readonly clock: Clock }) {}

  run(viewer: ViewerId, upTo: string): AdvanceProjectActivitySeenResult {
    const at = new Date(upTo);
    if (Number.isNaN(at.getTime()) || at.getTime() > this.deps.clock.now().getTime()) return { kind: "in_future" };
    return { kind: "ok", seenUpTo: this.deps.seen.advance(viewer, at.toISOString()) };
  }
}
