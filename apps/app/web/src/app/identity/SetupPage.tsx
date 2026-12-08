import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { fetchSetupInfo, postSetup, setAuthenticated, setupInfoQueryKey } from "./api.ts";
import { AuthPage } from "./AuthPage.tsx";
import { FormErrorNotice } from "./FormError.tsx";
import { NETWORK_ERROR, setupServerError, validateSetup, type FormError } from "./identity-copy.ts";
import { TextField } from "./TextField.tsx";
import styles from "./auth-form.module.css";

const TITLE = "Thiết lập admin lần đầu";

/** `/setup`: tạo admin đầu tiên, chỉ từ máy server (D-6). Username điền sẵn login `gh` khi đọc được. */
export function SetupPage() {
  const router = useRouter();
  const info = useQuery({
    queryKey: setupInfoQueryKey,
    queryFn: fetchSetupInfo,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  if (info.data === undefined) {
    return (
      <AuthPage testId="setup-page" width="setup" title={TITLE}>
        {info.isError ? <LoadError onRetry={() => void info.refetch()} /> : <p className={`${styles.meta} t-body`} data-testid="setup-loading">Đang kiểm tra máy này…</p>}
      </AuthPage>
    );
  }
  const result = info.data;
  if (!result.ok) {
    if (result.code === "already_set_up") {
      router.history.push("/");
      return null;
    }
    return (
      <AuthPage testId="setup-page" width="setup" title={TITLE}>
        <LoadError onRetry={() => void info.refetch()} />
      </AuthPage>
    );
  }
  if (!result.data.allowedHere) {
    return (
      <AuthPage testId="setup-page" width="setup" title={TITLE}>
        <Notice variant="warning" role="note" testId="setup-remote-denied" flush>
          <p className="t-body-strong">Chưa có tài khoản admin. Mở app trên chính máy đang chạy app để tạo admin.</p>
          <p className="t-meta">Vì an toàn, admin đầu tiên chỉ tạo được từ máy đó. Khi đã có admin, tải lại trang này để đăng nhập.</p>
        </Notice>
        <Button data-testid="setup-remote-reload" onClick={() => void info.refetch()}>Tải lại</Button>
      </AuthPage>
    );
  }
  return (
    <AuthPage testId="setup-page" width="setup" title={TITLE}>
      <SetupForm suggestedUsername={result.data.suggestedUsername} />
    </AuthPage>
  );
}

function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <Notice variant="error" role="alert" testId="setup-load-error" flush actions={<Button onClick={onRetry}>Thử lại</Button>}>
      <p>Không kết nối được app.</p>
      <p className="t-meta">Kiểm tra app còn đang chạy rồi thử lại.</p>
    </Notice>
  );
}

function SetupForm({ suggestedUsername }: { readonly suggestedUsername: string | null }) {
  const router = useRouter();
  const client = useQueryClient();
  const [username, setUsername] = useState(suggestedUsername ?? "");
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
    const result = await postSetup(username.trim(), password);
    setPending(false);
    if (result.ok) {
      setAuthenticated(client, result.data.user);
      router.history.push("/");
      return;
    }
    fail(result.code === "network" ? NETWORK_ERROR : setupServerError(result.code));
  };

  return (
    <form className={styles.form} noValidate onSubmit={(e) => void submit(e)}>
      <p className={`${styles.intro} t-body`}>App chưa có tài khoản nào. Tạo tài khoản admin để bắt đầu; từ nay mở app phải đăng nhập.</p>
      <p className={`${styles.meta} t-meta`}>Chỉ làm được trên chính máy đang chạy app.</p>
      <TextField
        label="Username GitHub"
        hint={suggestedUsername !== null ? "Lấy từ `gh` trên máy này. Sửa nếu chưa đúng." : "Không đọc được username từ `gh`. Nhập username GitHub của bạn."}
        value={username}
        onChange={setUsername}
        testId="setup-username"
        autoComplete="username"
        inputRef={refs.username}
        describedBy={error ? "setup-error" : undefined}
      />
      <TextField label="Mật khẩu" hint="Ít nhất 10 ký tự, khác username." type="password" value={password} onChange={setPassword} testId="setup-password" autoComplete="new-password" inputRef={refs.password} />
      <TextField label="Nhập lại mật khẩu" type="password" value={confirm} onChange={setConfirm} testId="setup-password-confirm" autoComplete="new-password" inputRef={refs.confirm} />
      <Notice variant="warning" role="note" title="Không dùng lại mật khẩu công ty" testId="setup-password-warning" flush>
        <p>App chạy qua HTTP, mật khẩu không được mã hoá khi gửi đi. Đặt một mật khẩu chỉ dùng cho Bridge Tools.</p>
      </Notice>
      {error ? (
        <FormErrorNotice
          error={error}
          testId="setup-error"
          id="setup-error"
          actions={error.goLogin ? <Button variant="ghost" onClick={() => router.history.push("/login")}>Đi tới đăng nhập</Button> : undefined}
        />
      ) : null}
      <div className={styles.submit}>
        <Button variant="primary" type="submit" data-testid="setup-submit" disabled={pending} aria-busy={pending}>
          {pending ? "Đang tạo admin…" : "Tạo admin và đăng nhập"}
        </Button>
      </div>
    </form>
  );
}
