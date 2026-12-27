import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { tools as registry } from "../tool-registry.ts";
import { deleteSession, fetchInvitePreview, inviteQueryKey, postInviteSignup, setAnonymous, setAuthenticated, type InvitePreviewDto } from "./api.ts";
import { AuthPage } from "./AuthPage.tsx";
import { FormErrorNotice } from "./FormError.tsx";
import { inviteSignupServerError, NETWORK_ERROR, validateSetup, type FormError } from "./identity-copy.ts";
import { grantLine, invitePageState, keepOnSignOut, toolName } from "./invite-page-logic.ts";
import { TextField } from "./TextField.tsx";
import { useSession } from "./use-session.ts";
import styles from "./auth-form.module.css";

const route = getRouteApi("/invite/$token");
const TITLE = "Tạo tài khoản";

/** `/invite/<token>` (059): công khai, không sidebar. Trạng thái: tải → lỗi tải → không còn hiệu lực → đã đăng nhập → form. */
export function InvitePage() {
  const { token } = route.useParams();
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const [unavailableOnSubmit, setUnavailableOnSubmit] = useState(false);
  const query = useQuery({
    queryKey: inviteQueryKey(token),
    queryFn: () => fetchInvitePreview(token),
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const preview = query.data;
  const signedInAs = session?.state === "authenticated" ? session.user.username : null;
  const state = invitePageState({ preview, unavailableOnSubmit, signedInAs });
  const goLogin = (): void => router.history.push("/login");

  let body;
  switch (state) {
    case "loading":
      body = query.isError ? <LoadError onRetry={() => void query.refetch()} /> : <p className={`${styles.meta} t-body`} data-testid="invite-loading">Đang kiểm tra link mời…</p>;
      break;
    case "load-error":
      body = <LoadError onRetry={() => void query.refetch()} />;
      break;
    case "unavailable":
      body = (
        <Notice variant="warning" role="note" title="Link mời không còn hiệu lực" testId="invite-unavailable" flush actions={<Button variant="ghost" data-testid="invite-go-login" onClick={goLogin}>Đi tới đăng nhập</Button>}>
          <p>Link có thể đã bị dừng, đã hết hạn hoặc bị chép thiếu. Nhờ người gửi link tạo link mới cho bạn.</p>
        </Notice>
      );
      break;
    case "signed-in":
      body = (
        <>
          <Notice testId="invite-signed-in" flush>
            <p>Bạn đang đăng nhập với tài khoản <strong>{signedInAs}</strong>.</p>
            <p className="t-meta">Link mời dùng để tạo tài khoản mới cho người chưa có tài khoản.</p>
          </Notice>
          <div className={styles.submit}>
            <Button variant="primary" data-testid="invite-go-home" onClick={() => router.history.push("/")}>Về trang chính</Button>
          </div>
          <div className={styles.submit}>
            <Button data-testid="invite-sign-out" onClick={() => void signOut()}>Đăng xuất để tạo tài khoản khác</Button>
          </div>
        </>
      );
      break;
    default:
      body = <InviteForm token={token} tools={preview?.ok ? preview.data.tools : []} onUnavailable={() => setUnavailableOnSubmit(true)} />;
  }

  async function signOut(): Promise<void> {
    const result = await deleteSession();
    // 401 coi như đã đăng xuất; lỗi khác (mạng) thì ở lại, như UserBlock.
    if (!result.ok && result.status !== 401) return;
    // Xoá dữ liệu của người cũ (trừ link đang xem) trước khi hiện form.
    // Đặt phiên anonymous trước, giữ query phiên (đang có observer) để trang vẽ lại.
    setAnonymous(client);
    client.removeQueries({ predicate: (q) => !keepOnSignOut(q.queryKey) });
  }

  return (
    <AuthPage testId="invite-page" width="setup" title={TITLE}>
      {body}
    </AuthPage>
  );
}

function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <Notice variant="error" role="alert" testId="invite-load-error" flush actions={<Button data-testid="invite-load-retry" onClick={onRetry}>Thử lại</Button>}>
      <p>Không kết nối được app.</p>
      <p className="t-meta">Kiểm tra app còn đang chạy rồi thử lại.</p>
    </Notice>
  );
}

function InviteForm({ token, tools, onUnavailable }: { readonly token: string; readonly tools: InvitePreviewDto["tools"]; readonly onUnavailable: () => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);
  const refs = { username: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null), confirm: useRef<HTMLInputElement>(null) };

  const fail = (e: FormError): void => {
    setError(e);
    if (e.field === "username" || e.field === "password" || e.field === "confirm") refs[e.field].current?.focus();
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (pending) return;
    const invalid = validateSetup(username, password, confirm);
    if (invalid !== null) return fail(invalid);
    setError(null);
    setPending(true);
    const result = await postInviteSignup(token, username.trim(), password);
    setPending(false);
    if (result.ok) {
      setAuthenticated(client, result.data);
      router.history.push("/");
      return;
    }
    if (result.code === "invite_unavailable") return onUnavailable();
    fail(result.code === "network" ? NETWORK_ERROR : inviteSignupServerError(result.code, result.retryAfterSec));
  };

  return (
    <form className={styles.form} noValidate data-testid="invite-form" onSubmit={(e) => void submit(e)}>
      <p className={`${styles.intro} t-body`}>Bạn được mời dùng Bridge Tools. Tạo tài khoản để xem:</p>
      <ul className={`${styles.grants} t-body`} data-testid="invite-grants">
        {tools.map((t) => (
          <li key={t.tool} data-testid="invite-grant" data-tool={t.tool}>{grantLine(toolName(registry, t.tool), t.projects)}</li>
        ))}
      </ul>
      <TextField
        label="Username GitHub"
        hint="Nhập đúng username GitHub của bạn; đây là tên đăng nhập."
        value={username}
        onChange={setUsername}
        testId="invite-username"
        autoComplete="username"
        inputRef={refs.username}
        describedBy={error ? "invite-error" : undefined}
      />
      <TextField label="Mật khẩu" hint="Ít nhất 10 ký tự, khác username." type="password" value={password} onChange={setPassword} testId="invite-password" autoComplete="new-password" inputRef={refs.password} />
      <TextField label="Nhập lại mật khẩu" type="password" value={confirm} onChange={setConfirm} testId="invite-password-confirm" autoComplete="new-password" inputRef={refs.confirm} />
      <Notice variant="warning" role="note" title="Không dùng lại mật khẩu công ty" testId="invite-password-warning" flush>
        <p>App chạy qua HTTP, mật khẩu không được mã hoá khi gửi đi. Đặt một mật khẩu chỉ dùng cho Bridge Tools.</p>
      </Notice>
      {error ? (
        <FormErrorNotice
          error={error}
          testId="invite-error"
          id="invite-error"
          actions={error.goLogin ? <Button variant="ghost" onClick={() => router.history.push("/login")}>Đi tới đăng nhập</Button> : undefined}
        />
      ) : null}
      <div className={styles.submit}>
        <Button variant="primary" type="submit" data-testid="invite-submit" disabled={pending} aria-busy={pending}>
          {pending ? "Đang tạo tài khoản…" : "Tạo tài khoản và đăng nhập"}
        </Button>
      </div>
      <p className={`${styles.meta} t-meta`} data-testid="invite-login-hint">
        Đã có tài khoản? <Link to="/login" data-testid="invite-login-link">Đăng nhập</Link>
      </p>
    </form>
  );
}
