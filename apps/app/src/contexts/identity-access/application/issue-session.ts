import type { Clock } from "../../../shared/ports/clock.port.ts";
import { sessionExpiresAt, type UserId } from "../domain/session.ts";
import type { SessionRepository } from "./session-repository.port.ts";
import type { SessionTokens } from "./session-tokens.port.ts";

/** Tạo phiên mới cho tài khoản (gọi trong `UnitOfWork.run`); trả token để đặt cookie. */
export function issueSession(deps: { sessions: SessionRepository; tokens: SessionTokens; clock: Clock }, userId: UserId): string {
  const createdAt = deps.clock.now().toISOString();
  const { token, tokenHash } = deps.tokens.generate();
  deps.sessions.add({ tokenHash, userId, createdAt, expiresAt: sessionExpiresAt(createdAt) });
  return token;
}
