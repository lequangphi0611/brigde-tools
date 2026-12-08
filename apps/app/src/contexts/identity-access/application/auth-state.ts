import type { UserAccountRepository } from "./user-account-repository.port.ts";

export type AuthStateName = "setup_required" | "ready";

/** Trạng thái xác thực của app: `setup_required` khi chưa có tài khoản nào (029, D-5). Chỉ đọc. */
export class AuthState {
  constructor(private readonly accounts: UserAccountRepository) {}

  current(): AuthStateName {
    return this.accounts.count() === 0 ? "setup_required" : "ready";
  }

  accountCount(): number {
    return this.accounts.count();
  }
}
