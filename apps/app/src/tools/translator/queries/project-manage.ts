import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import type { ViewerId } from "../../../shared/viewer.ts";
import type { ProjectActivitySeen } from "../contexts/tracking/application/project-activity-seen.port.ts";
import type { ProjectAudience } from "../contexts/tracking/application/project-audience.port.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { boardScanInfo, type BoardScanInfo } from "./project-info.ts";
import type { ProjectSource } from "../contexts/tracking/domain/issue.ts";
import { isAfter } from "../contexts/tracking/domain/timestamps.ts";

/**
 * Mục hoạt động của một board trên màn project (120a, ADR-0056 QĐ 6; 119, ADR-0057 QĐ 6): `added` = "Thêm bởi"; `self_granted` = một lượt
 * member tự cấp quyền xem (119). Cùng hình dạng cho mọi loại.
 */
export interface ProjectActivityItem {
  readonly kind: "added" | "self_granted";
  readonly userId: number;
  /** Tên đăng nhập hiện tại; `null` khi tài khoản không còn. */
  readonly username: string | null;
  readonly at: string;
  /** Của người khác người xem và sau mốc đã xem của người xem (chưa có mốc → mọi mục của người khác). */
  readonly isNew: boolean;
}

export interface ProjectManageRow {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  readonly source: ProjectSource;
  /** (119) "Board hạn chế": member không tự cấp được. */
  readonly restricted: boolean;
  /** (018) `pausedBy`: tên admin tạm dừng; `null` khi đang quét hoặc tài khoản không còn. */
  readonly scan: BoardScanInfo & { readonly pausedBy: string | null };
  /** Số member được xem board (hàng quyền board, kể cả tài khoản đang khoá). */
  readonly memberCount: number;
  /** Mục `added` (nếu có người thêm) trước, rồi mọi mục `self_granted` theo `at` tăng dần (119). Rỗng khi không có mục nào. */
  readonly activity: readonly ProjectActivityItem[];
}

/** DTO `GET /api/projects/manage` (120a, D-7). */
export interface ProjectManageView {
  /** Thời điểm đọc (ISO UTC): web gửi lại làm `upTo` của `PUT /api/projects/manage/seen`. */
  readonly asOf: string;
  readonly seenUpTo: string | null;
  /** Tổng số mục `isNew` (huy hiệu mục nav "Project"). */
  readonly newCount: number;
  /** Mọi board đang theo dõi, theo `seq` (board đã gỡ/đã bỏ không có). */
  readonly projects: readonly ProjectManageRow[];
}

/**
 * Read model màn project của admin (120a, D-7, ADR-0056 QĐ 6; route `adminOnly`): mọi board đang theo dõi kèm người thêm và (119, D-7) các
 * lượt tự cấp (tên qua port `ProjectAudience`), cờ hạn chế, số member được xem, mục mới so với mốc đã xem của chính người xem. Chỉ đọc,
 * trong một `UnitOfWork`.
 */
export class ProjectManageQuery {
  constructor(
    private readonly deps: {
      readonly tracking: TrackingRepository;
      readonly audience: ProjectAudience;
      readonly seen: ProjectActivitySeen;
      readonly unitOfWork: UnitOfWork;
      readonly clock: Clock;
    },
  ) {}

  get(input: { viewer: ViewerId; viewerUserId: number }): ProjectManageView {
    const { tracking, audience, seen, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): ProjectManageView => {
      const asOf = clock.now().toISOString();
      const seenUpTo = seen.get(input.viewer);
      const projects = tracking.listProjects();
      const viewers = audience.audienceOf(projects.map((p) => p.id));
      const selfGrants = tracking.listSelfGrants(projects.map((p) => p.id));
      const entries = new Map(
        projects.map((p) => [
          p.id,
          [...(p.addedBy ? [{ kind: "added" as const, ...p.addedBy }] : []), ...(selfGrants.get(p.id) ?? []).map((g) => ({ kind: "self_granted" as const, ...g }))],
        ]),
      );
      const names = audience.usernamesOf([...new Set([...[...entries.values()].flat().map((e) => e.userId), ...projects.flatMap((p) => p.scan.pausedBy ?? [])])]);
      const rows = projects.map((p): ProjectManageRow => {
        const activity = (entries.get(p.id) ?? []).map(
          (e): ProjectActivityItem => ({
            kind: e.kind,
            userId: e.userId,
            username: names.get(e.userId) ?? null,
            at: e.at,
            isNew: e.userId !== input.viewerUserId && (seenUpTo === null || isAfter(e.at, seenUpTo)),
          }),
        );
        return {
          seq: p.seq,
          title: p.title,
          owner: p.owner,
          ownerType: p.ownerType,
          number: p.number,
          source: p.source,
          restricted: p.restricted,
          scan: { ...boardScanInfo(p), pausedBy: p.scan.pausedBy === null ? null : (names.get(p.scan.pausedBy) ?? null) },
          memberCount: viewers.get(p.id)?.memberIds.length ?? 0,
          activity,
        };
      });
      const newCount = rows.reduce((n, r) => n + r.activity.filter((a) => a.isNew).length, 0);
      return { asOf, seenUpTo, newCount, projects: rows };
    });
  }
}
