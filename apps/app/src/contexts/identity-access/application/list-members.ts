import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { accountStatusOf, type AccountStatus } from "../domain/account-admin.ts";
import { inviteStatusAt, type InviteId, type InviteStatus } from "../domain/invite.ts";
import type { Role, UserId } from "../domain/session.ts";
import type { ProjectRef, ToolId } from "../domain/tool-access.ts";
import type { GrantableProjectCatalog } from "./grantable-project-catalog.port.ts";
import type { InviteRepository } from "./invite-repository.port.ts";
import { refOfProjectId } from "./invites.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export interface MemberSource {
  readonly inviteId: InviteId;
  readonly createdAt: string;
  /** Username người tạo link (`null` nếu tài khoản không còn). */
  readonly createdBy: string | null;
  readonly status: InviteStatus;
}

export interface MemberProjectView {
  readonly id: ProjectRef;
  readonly title: string | null;
  readonly ref: string;
  readonly tracked: boolean;
}

export type MemberAccessView =
  | { readonly kind: "full" }
  | { readonly kind: "granted"; readonly tools: readonly { readonly tool: ToolId; readonly projects: readonly MemberProjectView[] }[] };

export interface MemberView {
  readonly id: UserId;
  readonly username: string;
  readonly role: Role;
  readonly status: AccountStatus;
  readonly lockedAt: string | null;
  readonly mustChangePassword: boolean;
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
  /** Số phiên còn hạn. */
  readonly activeSessions: number;
  readonly isSelf: boolean;
  /** `null`: admin đầu tiên hoặc tài khoản không qua link mời. */
  readonly source: MemberSource | null;
  readonly access: MemberAccessView;
}

export interface ListMembersDeps {
  readonly accounts: UserAccountRepository;
  readonly sessions: SessionRepository;
  readonly invites: InviteRepository;
  readonly access: UserAccessRepository;
  readonly projects: GrantableProjectCatalog;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** Danh sách thành viên cho màn Thành viên (033, D-3): mọi tài khoản theo `id` tăng dần, đọc trong một `UnitOfWork`. Không trả hash. */
export class ListMembers {
  constructor(private readonly deps: ListMembersDeps) {}

  list(actor: UserId): MemberView[] {
    const { accounts, sessions, invites, access, projects, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => {
      const now = clock.now().toISOString();
      const all = accounts.list();
      const byId = new Map(all.map((a) => [a.id, a]));
      const active = sessions.countActiveByUser(now);
      const sources = invites.signupSources();
      return all.map((a): MemberView => {
        const inviteId = sources.get(a.id);
        const invite = inviteId === undefined ? null : invites.findById(inviteId);
        const source: MemberSource | null = invite
          ? { inviteId: invite.id, createdAt: invite.createdAt, createdBy: byId.get(invite.createdBy)?.username ?? null, status: inviteStatusAt(invite, now) }
          : null;
        const view: MemberAccessView =
          a.role === "admin"
            ? { kind: "full" }
            : {
                kind: "granted",
                tools: access.grantsOf(a.id).map((g) => {
                  const current = new Map(projects.projectsOf(g.tool).map((p) => [p.id, p]));
                  return {
                    tool: g.tool,
                    projects: (g.projects ?? []).map((id): MemberProjectView => {
                      const p = current.get(id);
                      return p ? { id, title: p.title, ref: p.ref, tracked: true } : { id, title: null, ref: refOfProjectId(id), tracked: false };
                    }),
                  };
                }),
              };
        return {
          id: a.id,
          username: a.username,
          role: a.role,
          status: accountStatusOf(a),
          lockedAt: a.lockedAt,
          mustChangePassword: a.mustChangePassword,
          createdAt: a.createdAt,
          lastLoginAt: a.lastLoginAt,
          activeSessions: active.get(a.id) ?? 0,
          isSelf: a.id === actor,
          source,
          access: view,
        };
      });
    });
  }
}
