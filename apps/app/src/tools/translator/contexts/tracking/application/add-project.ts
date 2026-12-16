import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { inScope, type ProjectScope } from "../../../../../shared/project-scope.ts";
import type { ProjectSource } from "../domain/issue.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { isOwnerAllowed } from "../domain/member-project-owners.ts";
import { parseProjectUrl, type ParseProjectUrlFailure } from "../domain/parse-project-url.ts";
import { sameProjectRef } from "../domain/project-ref.ts";
import { toCloseRule } from "../domain/suggest-close-rule.ts";
import type { MemberProjectOwners } from "./member-project-owners.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export interface AddProjectInput {
  readonly url: string;
  readonly statusField: string | null;
  readonly closedStatuses: readonly string[];
}

/** Người thêm (118, D-2): `userId` ghi vào "Thêm bởi" và event; `scope` quyết định kiểm owner và trả `already_tracked`. */
export interface ProjectAdder {
  readonly userId: number;
  readonly scope: ProjectScope;
}

export type AddProjectResult =
  | { readonly kind: "invalid"; readonly reason: ParseProjectUrlFailure | "closed_without_field" }
  | { readonly kind: "already_tracked"; readonly seq: number; readonly source: ProjectSource }
  /** (118) Phạm vi `only` và owner không có trong danh sách cho phép. */
  | { readonly kind: "owner_not_allowed" }
  /** (118) Board đang theo dõi ngoài phạm vi của người thêm; `seq` chỉ cho dòng log (HTTP không trả). */
  | { readonly kind: "tracked_not_granted"; readonly seq: number }
  | { readonly kind: "added"; readonly seq: number; readonly reactivated: boolean };

/**
 * Thêm project từ wizard (013b, ADR-0023; 118, ADR-0055), một `UnitOfWork`, không gọi GitHub (dựa vào bước kiểm vừa làm). Thứ tự (D-2):
 * URL sai → `invalid`; board đang theo dõi trong phạm vi → `already_tracked`; phạm vi `only` mà owner không được phép → `owner_not_allowed`
 * (kiểm lại vì danh sách có thể đổi sau bước Kiểm tra); board đang theo dõi ngoài phạm vi → `tracked_not_granted`; project đã bỏ → theo
 * dõi lại (`source = app`, lấy mốc lại, `seq` giữ); chưa có → hàng mới `source = app`, chưa lấy mốc. Khi `added`: ghi "Thêm bởi"
 * (ghi đè khi theo dõi lại) và phát `ProjectAdded` trong cùng transaction (handler ném → rollback). Phạm vi `all` không đọc danh sách
 * owner. Tên project do chu kỳ poll đầu ghi.
 */
export class AddProject {
  constructor(
    private readonly deps: {
      repository: TrackingRepository;
      unitOfWork: UnitOfWork;
      ghHost: string;
      owners: MemberProjectOwners;
      publisher: DomainEventPublisher;
      clock: Clock;
    },
  ) {}

  run(input: AddProjectInput, adder: ProjectAdder): AddProjectResult {
    const { repository, unitOfWork, ghHost, owners, publisher, clock } = this.deps;
    const parsed = parseProjectUrl(input.url, ghHost);
    if (!parsed.ok) return { kind: "invalid", reason: parsed.reason };
    if (input.statusField === null && input.closedStatuses.length > 0) return { kind: "invalid", reason: "closed_without_field" };
    const { ref } = parsed;
    const rule = toCloseRule(input.statusField, input.closedStatuses);
    return unitOfWork.run((): AddProjectResult => {
      const same = repository.listAllProjects().filter((p) => sameProjectRef(p, ref));
      const active = same.find((p) => p.removedAt === null);
      if (active && inScope(adder.scope, active.id)) return { kind: "already_tracked", seq: active.seq, source: active.source };
      if (adder.scope.kind === "only" && !isOwnerAllowed(owners.list(), ref.owner)) return { kind: "owner_not_allowed" };
      if (active) return { kind: "tracked_not_granted", seq: active.seq };
      const at = clock.now().toISOString();
      const addedBy = { userId: adder.userId, at };
      const removed = same[0];
      let added: { readonly id: string; readonly seq: number; readonly reactivated: boolean };
      if (removed) {
        repository.reactivateProject(removed.id, { ...rule, source: "app", addedBy });
        added = { id: removed.id, seq: removed.seq, reactivated: true };
      } else {
        const row = repository.insertProject({ id: trackedProjectId(ref), ...ref, ...rule, source: "app", addedBy });
        added = { id: row.id, seq: row.seq, reactivated: false };
      }
      publisher.publish([{ type: "ProjectAdded", projectId: added.id, addedBy: adder.userId, reactivated: added.reactivated, occurredAt: at }]);
      return { kind: "added", seq: added.seq, reactivated: added.reactivated };
    });
  }
}
