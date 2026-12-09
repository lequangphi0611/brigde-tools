import type { CurrentUser } from "../../contexts/identity-access/application/current-user.ts";
import type { UserAccess } from "../../contexts/identity-access/domain/tool-access.ts";
import type { IdentityApiDeps } from "../identity/identity-deps.ts";
import type { PushResolver, PushSubject } from "./push-hub.ts";

export function pushSubjectOf(user: CurrentUser, access: UserAccess): PushSubject {
  return { userId: user.userId, username: user.username, role: user.role, access, sessionTokenHash: user.sessionTokenHash };
}

/**
 * Kiểm lại một kết nối (D-6) bằng đúng `ResolveSession` + `ReadUserAccess` của cổng phiên/phân quyền: phiên hết hạn,
 * bị thu hồi, tài khoản bị khoá/xoá hoặc buộc đổi mật khẩu → `null` (đóng luồng); còn lại trả chủ thể với quyền hiện tại.
 */
export function createPushResolver(identity: Pick<IdentityApiDeps, "resolveSession" | "readAccess">): PushResolver {
  return (subject) => {
    const user = identity.resolveSession.resolveHash(subject.sessionTokenHash);
    if (!user || user.mustChangePassword) return null;
    return pushSubjectOf(user, identity.readAccess.of(user));
  };
}
