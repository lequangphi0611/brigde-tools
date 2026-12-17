import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { ProjectScope } from "../../../../../shared/project-scope.ts";
import type { ProjectSource } from "../domain/issue.ts";
import { isOwnerAllowed } from "../domain/member-project-owners.ts";
import { parseProjectUrl, type ParseProjectUrlFailure } from "../domain/parse-project-url.ts";
import { sameProjectRef } from "../domain/project-ref.ts";
import { checkTrackedBoard } from "../domain/self-grant.ts";
import type { MemberProjectOwners } from "./member-project-owners.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/** Người tự cấp (119, D-4): `userId` ghi vào lịch sử và event; `scope` quyết định "đã được cấp" và kiểm owner. */
export interface SelfGrantRequester {
  readonly userId: number;
  readonly scope: ProjectScope;
}

export type SelfGrantProjectResult =
  | { readonly kind: "granted"; readonly seq: number }
  | { readonly kind: "invalid"; readonly reason: ParseProjectUrlFailure }
  /** Board đã nằm trong phạm vi người gọi. */
  | { readonly kind: "already_tracked"; readonly seq: number; readonly source: ProjectSource }
  | { readonly kind: "owner_not_allowed" }
  | { readonly kind: "not_tracked" }
  /** Board hạn chế; `seq` chỉ cho dòng log (HTTP không trả). */
  | { readonly kind: "tracked_not_granted"; readonly seq: number };

/**
 * Tự cấp quyền xem board đã theo dõi (119, D-4, ADR-0057 QĐ 4), một `UnitOfWork`, không gọi GitHub: phân tích URL; tìm board đang theo dõi
 * trùng; quyết định (`checkTrackedBoard`, D-2); `grantable` → ghi một lượt tự cấp (`recordSelfGrant`) và phát `ProjectSelfGranted`
 * trong cùng transaction (composition root nối sang Identity cấp board cho người gọi; handler ném → rollback cả lịch sử). Phạm vi `all`
 * không bao giờ ghi (`already_tracked` hoặc `not_tracked`). Không đụng project đang xem.
 */
export class SelfGrantProject {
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

  run(url: string, requester: SelfGrantRequester): SelfGrantProjectResult {
    const { repository, unitOfWork, ghHost, owners, publisher, clock } = this.deps;
    const parsed = parseProjectUrl(url, ghHost);
    if (!parsed.ok) return { kind: "invalid", reason: parsed.reason };
    const { ref } = parsed;
    return unitOfWork.run((): SelfGrantProjectResult => {
      const tracked = repository.listProjects().find((p) => sameProjectRef(p, ref)) ?? null;
      const check = checkTrackedBoard(tracked, requester.scope, () => isOwnerAllowed(owners.list(), ref.owner));
      if (check.kind !== "self_grantable") return check;
      const at = clock.now().toISOString();
      repository.recordSelfGrant(check.id, requester.userId, at);
      publisher.publish([{ type: "ProjectSelfGranted", projectId: check.id, userId: requester.userId, occurredAt: at }]);
      return { kind: "granted", seq: check.seq };
    });
  }
}
