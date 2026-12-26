import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { postLogin, setAuthenticated } from "./api.ts";
import { AuthPage } from "./AuthPage.tsx";
import { FormErrorNotice } from "./FormError.tsx";
import { FORGOT_PASSWORD_ADMIN_HINT, FORGOT_PASSWORD_COPY, loginServerError, validateLogin, type FormError } from "./identity-copy.ts";
import { safeRedirect } from "./safe-redirect.ts";
import { TextField } from "./TextField.tsx";
import styles from "./auth-form.module.css";

const route = getRouteApi("/login");

/** `/login`: đăng nhập rồi về `redirect` (chỉ đường tương đối cùng gốc) hoặc `/`. */
export function LoginPage() {
  const router = useRouter();
  const client = useQueryClient();
  const { redirect } = route.useSearch();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [pending, setPending] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const fail = (e: FormError, clearPassword: boolean): void => {
    setError(e);
    if (clearPassword) setPassword("");
    (e.field === "username" ? usernameRef : passwordRef).current?.focus();
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (pending) return;
    const invalid = validateLogin(username, password);
    if (invalid !== null) return fail(invalid, false);
    setError(null);
    setPending(true);
    const result = await postLogin(username.trim(), password);
    setPending(false);
    if (result.ok) {
      setAuthenticated(client, result.data);
      router.history.push(safeRedirect(redirect));
      return;
    }
    if (result.code === "setup_required") {
      router.history.push("/setup");
      return;
    }
    fail(loginServerError(result.code, result.retryAfterSec), result.code !== "network");
  };

  return (
    <AuthPage
      testId="login-page"
      width="login"
      title="Đăng nhập"
      below={
        <div className={styles.forgot} data-testid="login-forgot">
          <p className="t-meta">{FORGOT_PASSWORD_COPY}</p>
          <p className={`${styles.meta} t-meta`}>
            {FORGOT_PASSWORD_ADMIN_HINT.lead}
            <code>{FORGOT_PASSWORD_ADMIN_HINT.command}</code>
          </p>
        </div>
      }
    >
      <form className={styles.form} noValidate onSubmit={(e) => void submit(e)}>
        <TextField label="Username" value={username} onChange={setUsername} testId="login-username" autoComplete="username" inputRef={usernameRef} describedBy={error ? "login-error" : undefined} />
        <TextField label="Mật khẩu" type="password" value={password} onChange={setPassword} testId="login-password" autoComplete="current-password" inputRef={passwordRef} describedBy={error ? "login-error" : undefined} />
        {error ? <FormErrorNotice error={error} testId="login-error" id="login-error" /> : null}
        <div className={styles.submit}>
          <Button variant="primary" type="submit" data-testid="login-submit" disabled={pending} aria-busy={pending}>
            {pending ? "Đang đăng nhập…" : "Đăng nhập"}
          </Button>
        </div>
      </form>
    </AuthPage>
  );
}
