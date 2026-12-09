import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { deleteSession, putPassword, sessionQueryKey, type SessionDto } from "./api.ts";
import { AuthPage } from "./AuthPage.tsx";
import { FormErrorNotice } from "./FormError.tsx";
import { passwordChangeServerError, validateForcedChange, type FormError } from "./identity-copy.ts";
import { safeRedirect } from "./safe-redirect.ts";
import { TextField } from "./TextField.tsx";
import { useSession } from "./use-session.ts";
import styles from "./auth-form.module.css";

const route = getRouteApi("/change-password");

/** `/change-password` (060): trang buộc đổi mật khẩu sau khi đăng nhập bằng mật khẩu tạm. Không sidebar; chỉ đổi hoặc đăng xuất. */
export function ChangePasswordPage() {
  const router = useRouter();
  const client = useQueryClient();
  const { redirect } = route.useSearch();
  const session = useSession();
  const username = session?.state === "authenticated" ? session.user.username : "";
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const refs = { current: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null), confirm: useRef<HTMLInputElement>(null) };

  const fail = (e: FormError): void => {
    setError(e);
    if (e.field === "current" || e.field === "password" || e.field === "confirm") refs[e.field].current?.focus();
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (pending) return;
    const invalid = validateForcedChange(current, next, confirm);
    if (invalid !== null) return fail(invalid);
    setError(null);
    setPending(true);
    const result = await putPassword(current, next);
    setPending(false);
    if (result.ok) {
      // Server đã tắt cờ và cấp cookie mới: cập nhật cache để guard không đá lại về trang này.
      client.setQueryData<SessionDto>(sessionQueryKey, (old) =>
        old?.state === "authenticated" ? { ...old, user: { ...old.user, mustChangePassword: false } } : old,
      );
      router.history.push(safeRedirect(redirect));
      return;
    }
    fail(passwordChangeServerError(result.code, result.retryAfterSec));
  };

  const logout = async (): Promise<void> => {
    if (loggingOut) return;
    setLoggingOut(true);
    const result = await deleteSession();
    setLoggingOut(false);
    if (!result.ok && result.status !== 401) return;
    client.setQueryData<SessionDto>(sessionQueryKey, { state: "anonymous" });
    router.history.push("/login");
    window.setTimeout(() => client.clear(), 0);
  };

  return (
    <AuthPage testId="password-change-page" width="setup" title="Đặt mật khẩu mới">
      <form className={styles.form} noValidate onSubmit={(e) => void submit(e)}>
        <p className={`${styles.intro} t-body`}>Mật khẩu của bạn vừa được đặt lại bằng mật khẩu tạm. Đặt mật khẩu mới để tiếp tục dùng Bridge Tools.</p>
        <p className={`${styles.meta} t-meta`}>
          Đang đăng nhập: <span data-testid="password-change-username">{username}</span>
        </p>
        <input hidden readOnly autoComplete="username" value={username} aria-hidden="true" tabIndex={-1} />
        <TextField label="Mật khẩu tạm" type="password" value={current} onChange={setCurrent} testId="password-change-current" autoComplete="current-password" inputRef={refs.current} describedBy={error ? "password-change-error" : undefined} />
        <TextField label="Mật khẩu mới" hint="Ít nhất 10 ký tự, khác username." type="password" value={next} onChange={setNext} testId="password-change-new" autoComplete="new-password" inputRef={refs.password} />
        <TextField label="Nhập lại mật khẩu mới" type="password" value={confirm} onChange={setConfirm} testId="password-change-confirm" autoComplete="new-password" inputRef={refs.confirm} />
        <Notice variant="warning" role="note" title="Không dùng lại mật khẩu công ty" testId="password-change-warning" flush>
          <p>App chạy qua HTTP, mật khẩu không được mã hoá khi gửi đi. Đặt một mật khẩu chỉ dùng cho Bridge Tools.</p>
        </Notice>
        {error ? <FormErrorNotice error={error} testId="password-change-error" id="password-change-error" /> : null}
        <div className={styles.submit}>
          <Button variant="primary" type="submit" data-testid="password-change-submit" disabled={pending} aria-busy={pending}>
            {pending ? "Đang đổi…" : "Đổi mật khẩu"}
          </Button>
          <Button variant="ghost" type="button" data-testid="password-change-logout" disabled={loggingOut} onClick={() => void logout()}>
            Đăng xuất
          </Button>
        </div>
      </form>
    </AuthPage>
  );
}
