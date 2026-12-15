import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { signupDecision, type InviteId, type SignupUnavailableReason } from "../domain/invite.ts";
import { checkPasswordPolicy, type PasswordPolicyError } from "../domain/password-policy.ts";
import { viewerIdOf, type UserId } from "../domain/session.ts";
import { checkToolGrants, type GrantableTool, type ToolGrant } from "../domain/tool-access.ts";
import { parseUsername } from "../domain/username.ts";
import type { GrantableProjectCatalog } from "./grantable-project-catalog.port.ts";
import { issueSession } from "./issue-session.ts";
import type { InviteRepository } from "./invite-repository.port.ts";
import type { PasswordHasher } from "./password-hasher.port.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { SessionTokens } from "./session-tokens.port.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

/** Lý do (chỉ vào log) khiến link không dùng được; ra ngoài API chỉ có một mã `invite_unavailable`. */
export type InviteUnavailableReason = SignupUnavailableReason | "template_invalid";

export type SignUpWithInviteResult =
  | {
      readonly ok: true;
      readonly userId: UserId;
      readonly inviteId: InviteId;
      readonly user: { readonly username: string; readonly role: "member"; readonly mustChangePassword: false };
      readonly sessionToken: string;
      readonly grants: readonly ToolGrant[];
    }
  | { readonly ok: false; readonly error: "invalid_username" | PasswordPolicyError }
  | { readonly ok: false; readonly error: "invite_unavailable"; readonly reason: InviteUnavailableReason; readonly inviteId: InviteId | null }
  | { readonly ok: false; readonly error: "username_taken"; readonly inviteId: InviteId };

export interface SignUpWithInviteDeps {
  readonly invites: InviteRepository;
  readonly accounts: UserAccountRepository;
  readonly access: UserAccessRepository;
  readonly sessions: SessionRepository;
  readonly hasher: PasswordHasher;
  readonly tokens: SessionTokens;
  readonly unitOfWork: UnitOfWork;
  /** Phát `AccountCreated` (103) trong giao dịch tạo tài khoản. */
  readonly events: DomainEventPublisher;
  readonly clock: Clock;
  /** Danh mục tool cấp được, do nền tảng khai. */
  readonly catalog: readonly GrantableTool[];
}

const isUsernameKeyConflict = (e: unknown): boolean => e instanceof Error && /UNIQUE/.test(e.message) && /username_key/.test(e.message);

/**
 * Tạo tài khoản `member` qua link mời (059, D-3). Quyền mẫu chép bằng `checkToolGrants` + `replaceGrants` TRONG giao dịch này
 * (không qua `SetUserAccess.set`: `UnitOfWork` không lồng). Băm ngoài giao dịch; link và username kiểm lại trong giao dịch.
 * Phát `AccountCreated` (103) trong giao dịch. Không có tham số vai trò: luôn `member`.
 */
export class SignUpWithInvite {
  constructor(private readonly deps: SignUpWithInviteDeps) {}

  async signUp(token: string, usernameInput: string, passwordInput: string): Promise<SignUpWithInviteResult> {
    const { invites, accounts, hasher, unitOfWork, clock } = this.deps;
    const username = parseUsername(usernameInput);
    if (!username.ok) return username;
    const policy = checkPasswordPolicy(passwordInput, username.username);
    if (!policy.ok) return policy;

    const early = invites.findByToken(token);
    const earlyDecision = signupDecision(early, clock.now().toISOString());
    if (!earlyDecision.ok || early === null) return { ok: false, error: "invite_unavailable", reason: earlyDecision.ok ? "unknown" : earlyDecision.reason, inviteId: early?.id ?? null };
    const inviteId = early.id;
    if (accounts.findByUsernameKey(username.usernameKey)) return { ok: false, error: "username_taken", inviteId };

    const passwordHash = await hasher.hash(policy.password);
    try {
      return unitOfWork.run((): SignUpWithInviteResult => this.write(token, username, passwordHash));
    } catch (e) {
      // Đua với một lần tạo khác cùng username: giao dịch đã huỷ.
      if (isUsernameKeyConflict(e)) return { ok: false, error: "username_taken", inviteId };
      throw e;
    }
  }

  private write(token: string, username: { username: string; usernameKey: string }, passwordHash: string): SignUpWithInviteResult {
    const { invites, accounts, access, clock, catalog, events } = this.deps;
    const now = clock.now().toISOString();
    const invite = invites.findByToken(token);
    const decision = signupDecision(invite, now);
    if (!decision.ok || invite === null) return { ok: false, error: "invite_unavailable", reason: decision.ok ? "unknown" : decision.reason, inviteId: invite?.id ?? null };
    if (accounts.findByUsernameKey(username.usernameKey)) return { ok: false, error: "username_taken", inviteId: invite.id };
    const checked = checkToolGrants(invite.grants, catalog);
    if (!checked.ok) return { ok: false, error: "invite_unavailable", reason: "template_invalid", inviteId: invite.id };
    const account = accounts.add({ username: username.username, usernameKey: username.usernameKey, role: "member", passwordHash, createdAt: now });
    access.replaceGrants(account.id, checked.grants, now);
    invites.recordSignup(account.id, invite.id, now);
    accounts.recordLogin(account.id, now);
    const sessionToken = issueSession(this.deps, account.id);
    events.publish([{ type: "AccountCreated", userId: account.id, viewerId: viewerIdOf(account.id), role: "member", occurredAt: now }]);
    return { ok: true, userId: account.id, inviteId: invite.id, user: { username: account.username, role: "member", mustChangePassword: false }, sessionToken, grants: checked.grants };
  }
}

export interface InvitePreviewTool {
  readonly tool: string;
  /** Chỉ project đang theo dõi, theo thứ tự quyền mẫu; vắng khi tool `scope: "none"`. */
  readonly projects?: readonly { readonly title: string | null; readonly ref: string }[];
}

export type InvitePreviewResult = { readonly ok: true; readonly tools: readonly InvitePreviewTool[] } | { readonly ok: false; readonly error: "invite_unavailable" };

export interface GetInvitePreviewDeps {
  readonly invites: InviteRepository;
  readonly projects: GrantableProjectCatalog;
  readonly clock: Clock;
  readonly catalog: readonly GrantableTool[];
}

/** Xem trước link mời cho trang công khai (059, D-2): không lộ token, id link, id project, người tạo, hạn dùng. Chỉ đọc. */
export class GetInvitePreview {
  constructor(private readonly deps: GetInvitePreviewDeps) {}

  preview(token: string): InvitePreviewResult {
    const { invites, projects, clock, catalog } = this.deps;
    const invite = invites.findByToken(token);
    if (!signupDecision(invite, clock.now().toISOString()).ok || invite === null) return { ok: false, error: "invite_unavailable" };
    if (!checkToolGrants(invite.grants, catalog).ok) return { ok: false, error: "invite_unavailable" };
    return {
      ok: true,
      // Thứ tự theo quyền mẫu đã lưu (checkInviteTemplate đã chuẩn hoá).
      tools: invite.grants.map((g): InvitePreviewTool => {
        if (g.projects === null) return { tool: g.tool };
        const tracked = new Map(projects.projectsOf(g.tool).map((p) => [p.id, p]));
        const shown = g.projects.flatMap((id) => {
          const p = tracked.get(id);
          return p ? [{ title: p.title, ref: p.ref }] : [];
        });
        return { tool: g.tool, projects: shown };
      }),
    };
  }
}
