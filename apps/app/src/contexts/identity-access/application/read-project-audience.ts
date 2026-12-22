import type { Clock } from "../../../shared/ports/clock.port.ts";
import { inviteStatusAt } from "../domain/invite.ts";
import type { UserId } from "../domain/session.ts";
import type { InviteRepository } from "./invite-repository.port.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

/** Người xem của một project (120a, D-6): member có hàng quyền project, số link mời còn hiệu lực có project trong quyền mẫu. */
export interface ProjectAudienceView {
  readonly memberIds: readonly UserId[];
  readonly activeInviteCount: number;
}

/**
 * Đọc người xem của project (120a, D-6, ADR-0056 QĐ 5) cho port `ProjectAudience` của translator (adapter ở composition root;
 * Identity không biết tool, id project mờ). `memberIds`: tài khoản vai trò `member` (kể cả đang khoá) có hàng quyền project của
 * tool, theo `id` tăng dần; `activeInviteCount`: link mời `active` lúc `Clock.now()` có project trong quyền mẫu của tool. Project
 * không ai xem thì vắng trong map. Chỉ đọc, đồng bộ.
 */
export class ReadProjectAudience {
  constructor(
    private readonly deps: {
      readonly accounts: UserAccountRepository;
      readonly access: UserAccessRepository;
      readonly invites: InviteRepository;
      readonly clock: Clock;
    },
  ) {}

  audienceOf(tool: string, projectIds: readonly string[]): Map<string, ProjectAudienceView> {
    const wanted = new Set(projectIds);
    const members = new Map<string, UserId[]>();
    const invites = new Map<string, number>();
    if (wanted.size === 0) return new Map();
    for (const account of this.deps.accounts.list()) {
      if (account.role !== "member") continue;
      for (const grant of this.deps.access.grantsOf(account.id)) {
        if (grant.tool !== tool) continue;
        for (const p of grant.projects ?? []) if (wanted.has(p)) members.set(p, [...(members.get(p) ?? []), account.id]);
      }
    }
    const now = this.deps.clock.now().toISOString();
    for (const invite of this.deps.invites.list()) {
      if (inviteStatusAt(invite, now) !== "active") continue;
      const projects = new Set(invite.grants.filter((g) => g.tool === tool).flatMap((g) => g.projects ?? []));
      for (const p of projects) if (wanted.has(p)) invites.set(p, (invites.get(p) ?? 0) + 1);
    }
    const out = new Map<string, ProjectAudienceView>();
    for (const p of wanted) {
      const memberIds = members.get(p) ?? [];
      const activeInviteCount = invites.get(p) ?? 0;
      if (memberIds.length > 0 || activeInviteCount > 0) out.set(p, { memberIds, activeInviteCount });
    }
    return out;
  }

  /** Tên đăng nhập theo id tài khoản; id không còn tài khoản thì vắng. */
  usernamesOf(userIds: readonly UserId[]): Map<UserId, string> {
    const out = new Map<UserId, string>();
    for (const id of new Set(userIds)) {
      const account = this.deps.accounts.findById(id);
      if (account) out.set(id, account.username);
    }
    return out;
  }
}
