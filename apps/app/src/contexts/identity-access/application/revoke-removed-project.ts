import type { InviteRepository } from "./invite-repository.port.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";

/** Lệnh thu hồi board đã gỡ (120a): tool và id project (mờ với Identity). */
export interface RevokeRemovedProjectCommand {
  readonly tool: string;
  readonly projectId: string;
}

/** Số hàng quyền đã xoá và số link mời đã đổi quyền mẫu (cho dòng log `[projects] REMOVE`). */
export interface RevokedProjectCounts {
  readonly grants: number;
  readonly invites: number;
}

/**
 * Thu hồi board đã gỡ (120a, ADR-0056 QĐ 2): xoá mọi hàng quyền project của board (mọi tài khoản) và bỏ board khỏi quyền mẫu tool
 * của mọi link mời (mọi trạng thái; bổ sung ADR-0032). Gọi từ handler `ProjectRemoved` mà composition root lắp, trong transaction
 * của bên phát (chỉ ghi DB; ném → rollback cả việc gỡ). Thêm lại board sau này không "hồi sinh" quyền cũ. Không log, không event.
 */
export class RevokeRemovedProject {
  constructor(private readonly deps: { readonly access: UserAccessRepository; readonly invites: InviteRepository }) {}

  handle = (command: RevokeRemovedProjectCommand): RevokedProjectCounts => ({
    grants: this.deps.access.removeProjectGrants(command.tool, command.projectId),
    invites: this.deps.invites.removeProjectFromTemplates(command.tool, command.projectId),
  });
}
