import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type SetProjectRestrictedResult =
  | { readonly kind: "ok"; readonly seq: number; readonly restricted: boolean }
  /** Không có board đang theo dõi với `seq` này (kể cả hàng đã bỏ/đã gỡ). */
  | { readonly kind: "project_not_found" };

/**
 * Đặt/bỏ "board hạn chế" (119, D-1, ADR-0057 QĐ 2), chỉ admin (route `write`), một `UnitOfWork`: board **đang theo dõi** theo `seq`
 * (mọi nguồn, kể cả `config`); ghi cờ. Không đụng quyền đã cấp (bật không thu hồi lượt tự cấp), không phát event. Ghi cùng giá trị vẫn `ok`.
 * Người đặt chỉ dùng cho dòng log (composition root).
 */
export class SetProjectRestricted {
  constructor(private readonly deps: { repository: TrackingRepository; unitOfWork: UnitOfWork }) {}

  run(seq: number, restricted: boolean): SetProjectRestrictedResult {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run((): SetProjectRestrictedResult => {
      const project = repository.listProjects().find((p) => p.seq === seq);
      if (!project) return { kind: "project_not_found" };
      repository.setProjectRestricted(project.id, restricted);
      return { kind: "ok", seq, restricted };
    });
  }
}
