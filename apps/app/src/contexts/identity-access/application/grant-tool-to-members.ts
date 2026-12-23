import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { checkGrantToAdd, grantAddition, grantTargetOutcome, type GrantToAddError } from "../domain/bulk-grant.ts";
import type { UserId } from "../domain/session.ts";
import type { GrantableTool, ToolGrant, ToolGrantInput } from "../domain/tool-access.ts";
import type { GrantableProjectCatalog } from "./grantable-project-catalog.port.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

/** Kết quả của một người: `granted` = có thêm tool hoặc board; `unchanged` = đã có đủ. */
export type GrantMemberOutcome = "granted" | "unchanged" | "not_found" | "skipped_admin" | "skipped_locked";

export interface GrantMemberResult {
  readonly userId: UserId;
  readonly outcome: GrantMemberOutcome;
  /** Số board mới được thêm (0 với tool không theo board hoặc khi không đổi). */
  readonly projectsAdded: number;
}

export type GrantToolToMembersResult =
  | { readonly ok: true; readonly grant: ToolGrant; readonly results: readonly GrantMemberResult[] }
  | { readonly ok: false; readonly error: "actor_not_admin" | GrantToAddError };

export interface GrantToolToMembersDeps {
  readonly accounts: UserAccountRepository;
  readonly access: UserAccessRepository;
  readonly projects: GrantableProjectCatalog;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  readonly catalog: readonly GrantableTool[];
}

/**
 * Cấp thêm quyền cho nhiều member (131, D-3): một tool (kèm board nếu tool theo board) cộng thêm vào quyền đang có, trong một `UnitOfWork`.
 * Người thao tác phải là admin chưa khoá; bỏ qua admin và tài khoản đang khoá (user chốt 2026-12-23). Không bao giờ thu hồi quyền,
 * không thu hồi phiên (quyền đọc lại mỗi request), không event.
 */
export class GrantToolToMembers {
  constructor(private readonly deps: GrantToolToMembersDeps) {}

  grant(actor: UserId, input: ToolGrantInput, userIds: readonly UserId[]): GrantToolToMembersResult {
    const { accounts, access, projects, unitOfWork, clock, catalog } = this.deps;
    return unitOfWork.run((): GrantToolToMembersResult => {
      const actorAccount = accounts.findById(actor);
      if (!actorAccount || actorAccount.role !== "admin" || actorAccount.lockedAt !== null) return { ok: false, error: "actor_not_admin" };
      const checked = checkGrantToAdd(input, catalog, (tool) => projects.projectsOf(tool).map((p) => p.id));
      if (!checked.ok) return checked;
      const { grant } = checked;
      const at = clock.now().toISOString();
      const results = [...new Set(userIds)].map((userId): GrantMemberResult => {
        const outcome = grantTargetOutcome(accounts.findById(userId));
        if (outcome !== "eligible") return { userId, outcome, projectsAdded: 0 };
        const addition = grantAddition(access.grantsOf(userId).find((g) => g.tool === grant.tool), grant);
        if (addition.kind === "unchanged") return { userId, outcome: "unchanged", projectsAdded: 0 };
        access.addToolGrant(userId, grant.tool, addition.projects, at);
        return { userId, outcome: "granted", projectsAdded: addition.projects?.length ?? 0 };
      });
      return { ok: true, grant, results };
    });
  }
}
