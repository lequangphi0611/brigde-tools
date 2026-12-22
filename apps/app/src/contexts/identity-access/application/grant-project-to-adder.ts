import type { UserId } from "../domain/session.ts";
import type { UserAccessRepository } from "./user-access-repository.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

/** Lệnh cấp board cho người vừa thêm nó (118): id tài khoản, tool, id project (mờ với Identity). */
export interface GrantProjectToAdderCommand {
  readonly userId: UserId;
  readonly tool: string;
  readonly projectId: string;
}

/**
 * Cấp board cho người thêm (118, ADR-0055 QĐ 4): đường ghi quyền CỘNG THÊM một project (các đường khác thay toàn bộ). Gọi từ handler
 * `ProjectAdded` mà composition root lắp, trong transaction của bên phát (chỉ ghi DB; ném → rollback cả việc thêm board). Tài khoản
 * không có hoặc `admin` (đã xem mọi board) → không làm gì; `member` không còn quyền tool → không làm gì (board vẫn được thêm, admin vẫn
 * xem được); đã có → không làm gì. Không log, không event.
 */
export class GrantProjectToAdder {
  constructor(private readonly deps: { readonly accounts: UserAccountRepository; readonly access: UserAccessRepository }) {}

  handle = (command: GrantProjectToAdderCommand): void => {
    const account = this.deps.accounts.findById(command.userId);
    if (!account || account.role !== "member") return;
    this.deps.access.addProjectGrant(command.userId, command.tool, command.projectId);
  };
}
