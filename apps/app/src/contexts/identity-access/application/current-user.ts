import type { Role, UserId } from "../domain/session.ts";

/** Người dùng hiện tại của một request (kết quả `ResolveSession`). */
export interface CurrentUser {
  readonly userId: UserId;
  readonly username: string;
  readonly role: Role;
  readonly sessionTokenHash: string;
}

export interface UserView {
  readonly username: string;
  readonly role: Role;
}
