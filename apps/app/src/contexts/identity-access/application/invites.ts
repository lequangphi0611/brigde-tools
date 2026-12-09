import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import {
  checkInviteTemplate,
  expiresAtOf,
  inviteStatusAt,
  MAX_INVITE_DAYS,
  MIN_INVITE_DAYS,
  stopDecision,
  type Invite,
  type InviteId,
  type InviteStatus,
  type InviteTemplateError,
} from "../domain/invite.ts";
import type { UserId } from "../domain/session.ts";
import type { GrantableTool, ProjectRef, ToolGrantInput, ToolId } from "../domain/tool-access.ts";
import type { GrantableProjectCatalog } from "./grantable-project-catalog.port.ts";
import type { InviteRepository } from "./invite-repository.port.ts";
import type { InviteTokens } from "./invite-tokens.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

export interface InviteDeps {
  readonly invites: InviteRepository;
  readonly accounts: UserAccountRepository;
  readonly tokens: InviteTokens;
  readonly projects: GrantableProjectCatalog;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** Danh mục tool cấp được, do nền tảng khai. */
  readonly catalog: readonly GrantableTool[];
}

export type CreateInviteError = InviteTemplateError | "invalid_expiry";
export type CreateInviteResult = { readonly ok: true; readonly invite: Invite } | { readonly ok: false; readonly error: CreateInviteError };

/** Tạo link mời (058, D-4): kiểm quyền mẫu, sinh token, ghi trong một `UnitOfWork`. Không event. */
export class CreateInvite {
  constructor(private readonly deps: InviteDeps) {}

  create(createdBy: UserId, input: { tools: readonly ToolGrantInput[]; expiresInDays: number | null }): CreateInviteResult {
    const { invites, tokens, projects, unitOfWork, clock, catalog } = this.deps;
    const days = input.expiresInDays;
    if (days !== null && (!Number.isInteger(days) || days < MIN_INVITE_DAYS || days > MAX_INVITE_DAYS)) return { ok: false, error: "invalid_expiry" };
    return unitOfWork.run((): CreateInviteResult => {
      const checked = checkInviteTemplate(input.tools, catalog, (tool) => projects.projectsOf(tool).map((p) => p.id));
      if (!checked.ok) return checked;
      const createdAt = clock.now().toISOString();
      const base = { grants: checked.grants, createdBy, createdAt, expiresAt: expiresAtOf(createdAt, days) };
      let draft = { token: tokens.generate(), ...base };
      let id: InviteId;
      try {
        id = invites.add(draft);
      } catch (e) {
        // Token trùng (UNIQUE, xác suất không đáng kể): sinh lại đúng một lần; lỗi khác hoặc trùng lần hai thì ném.
        if (!(e instanceof Error) || !/UNIQUE/.test(e.message)) throw e;
        draft = { token: tokens.generate(), ...base };
        id = invites.add(draft);
      }
      return { ok: true, invite: { id, ...draft, stoppedAt: null, stoppedBy: null } };
    });
  }
}

export type StopInviteResult = { readonly ok: true; readonly invite: Invite } | { readonly ok: false; readonly error: "invite_not_found" | "invite_not_active" };

/** Dừng mời (058, D-4): chỉ link `active`; một chiều. */
export class StopInvite {
  constructor(private readonly deps: InviteDeps) {}

  stop(id: InviteId, by: UserId): StopInviteResult {
    const { invites, unitOfWork, clock } = this.deps;
    return unitOfWork.run((): StopInviteResult => {
      const invite = invites.findById(id);
      if (!invite) return { ok: false, error: "invite_not_found" };
      const at = clock.now().toISOString();
      const decision = stopDecision(invite, at);
      if (!decision.ok) return decision;
      invites.markStopped(id, at, by);
      return { ok: true, invite: { ...invite, stoppedAt: at, stoppedBy: by } };
    });
  }
}

export interface InviteProjectView {
  readonly id: ProjectRef;
  readonly title: string | null;
  readonly ref: string;
  readonly tracked: boolean;
}

export interface InviteView {
  readonly invite: Invite;
  readonly status: InviteStatus;
  /** Username người tạo (`null` nếu tài khoản không còn). */
  readonly createdByName: string | null;
  /** Số tài khoản đã tạo qua link này (059, `invite_signup`). */
  readonly joinedCount: number;
  readonly tools: readonly { readonly tool: ToolId; readonly projects: readonly InviteProjectView[] }[];
}

/** `org:<owner>/<number>` → `owner/number`; dạng khác → nguyên id. */
export function refOfProjectId(id: ProjectRef): string {
  const m = /^org:(.+\/\d+)$/.exec(id);
  return m?.[1] ?? id;
}

/** Danh sách link mời kèm trạng thái tại `Clock` và project tra theo danh mục hiện hành (058, D-4). */
export class ListInvites {
  constructor(private readonly deps: InviteDeps) {}

  list(): InviteView[] {
    const { invites, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const counts = invites.signupCounts();
      return invites.list().map((invite) => this.viewOf(invite, counts));
    });
  }

  /** View của một link (trạng thái tại `Clock`, project theo danh mục hiện hành). Chỉ đọc. */
  viewOf(invite: Invite, counts?: ReadonlyMap<InviteId, number>): InviteView {
    const { accounts, projects, clock } = this.deps;
    return {
      joinedCount: counts ? (counts.get(invite.id) ?? 0) : this.deps.invites.signupCountOf(invite.id),
      invite,
      status: inviteStatusAt(invite, clock.now().toISOString()),
      createdByName: accounts.findById(invite.createdBy)?.username ?? null,
      tools: invite.grants.map((g) => {
        const current = new Map(projects.projectsOf(g.tool).map((p) => [p.id, p]));
        return {
          tool: g.tool,
          projects: (g.projects ?? []).map((id): InviteProjectView => {
            const p = current.get(id);
            return p ? { id, title: p.title, ref: p.ref, tracked: true } : { id, title: null, ref: refOfProjectId(id), tracked: false };
          }),
        };
      }),
    };
  }
}

export interface GrantableToolView {
  readonly tool: ToolId;
  readonly scope: "project" | "none";
  readonly projects: readonly { readonly id: ProjectRef; readonly title: string | null; readonly ref: string }[];
}

/** Danh mục tool cấp được kèm project cho bộ chọn của khu Quản trị (058, D-4). */
export class ListGrantableTools {
  constructor(private readonly deps: Pick<InviteDeps, "projects" | "catalog">) {}

  list(): GrantableToolView[] {
    const { projects, catalog } = this.deps;
    return catalog.map((t) => ({ tool: t.id, scope: t.scope, projects: t.scope === "project" ? projects.projectsOf(t.id).map((p) => ({ id: p.id, title: p.title, ref: p.ref })) : [] }));
  }
}
