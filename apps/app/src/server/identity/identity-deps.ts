import type { Context } from "hono";
import type { AuthState } from "../../contexts/identity-access/application/auth-state.ts";
import type { ChangePassword } from "../../contexts/identity-access/application/change-password.ts";
import type { GetGitHubLogin, SetGitHubLogin } from "../../contexts/identity-access/application/github-login.ts";
import type { LogIn } from "../../contexts/identity-access/application/log-in.ts";
import type { LogOut } from "../../contexts/identity-access/application/log-out.ts";
import type { ReadUserAccess } from "../../contexts/identity-access/application/read-user-access.ts";
import type { ResolveSession } from "../../contexts/identity-access/application/resolve-session.ts";
import type { ServerGitHubLogin } from "../../contexts/identity-access/application/server-github-login.port.ts";
import type { SetUpFirstAdmin } from "../../contexts/identity-access/application/set-up-first-admin.ts";

/** Phần của `Deps` mà `server/identity/` dùng (029): use case Identity + chỗ lắp địa chỉ client, cookie, log. */
export interface IdentityApiDeps {
  readonly authState: AuthState;
  readonly setUp: SetUpFirstAdmin;
  readonly logIn: LogIn;
  readonly logOut: LogOut;
  readonly changePassword: ChangePassword;
  readonly resolveSession: ResolveSession;
  /** Quyền của người dùng (030): cổng phân quyền và `GET /api/session` đọc mỗi request. */
  readonly readAccess: ReadUserAccess;
  readonly serverLogin: ServerGitHubLogin;
  /** GitHub login của chính người gọi (104): đọc (tra lười) và lưu (luôn tra lại). */
  readonly getGitHubLogin: GetGitHubLogin;
  readonly setGitHubLogin: SetGitHubLogin;
  /** Tên cookie phiên (`bt_session_<port>`). */
  readonly cookieName: string;
  /** Địa chỉ client của request; nhánh fake có thể bị harness ghi đè. */
  readonly clientAddress: (c: Context) => string;
  /** In một dòng `[auth]` (đã dựng bằng `authLine`). */
  readonly log: (line: string) => void;
}
