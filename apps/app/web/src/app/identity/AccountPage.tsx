import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PageLayout, TopbarTitle } from "../../shared/ui/PageLayout.tsx";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { fetchSession, putPassword, sessionQueryKey } from "./api.ts";
import { FormErrorNotice } from "./FormError.tsx";
import { passwordChangeServerError, validatePasswordChange, type FormError } from "./identity-copy.ts";
import { TextField } from "./TextField.tsx";
import { AccountArea } from "./AccountArea.tsx";
import { AccountGitHubLogin } from "./AccountGitHubLogin.tsx";
import { showsGitHubLogin } from "./tool-access.ts";
import styles from "./AccountPage.module.css";

/** `/account`: thông tin tài khoản + GitHub login (104, chỉ người có translator) + tự đổi mật khẩu (029 D-8); mục "Thông tin" của khu Tài khoản (thanh con 073). */
export function AccountPage() {
  const session = useQuery({
    queryKey: sessionQueryKey,
    queryFn: async () => {
      const r = await fetchSession();
      if (!r.ok) throw new Error("session unavailable");
      return r.data;
    },
    staleTime: Infinity,
  });
  const user = session.data?.state === "authenticated" ? session.data.user : null;
  return (
    <PageLayout width="form" topbar={<TopbarTitle>Tài khoản</TopbarTitle>} data-testid="account-page">
      <AccountArea>
        <div className={styles.body}>
          <section aria-labelledby="account-info-h" className={styles.section}>
            <h2 id="account-info-h" className="t-title-section">Thông tin</h2>
            <dl className={styles.facts}>
              <dt className="t-label">Tên đăng nhập</dt>
              <dd data-testid="account-username">{user?.username ?? ""}</dd>
              <dt className="t-label">Vai trò</dt>
              <dd data-testid="account-role">{user === null ? "" : user.role === "admin" ? "Admin" : "Thành viên"}</dd>
            </dl>
          </section>
          {showsGitHubLogin(session.data) ? <AccountGitHubLogin /> : null}
          <section aria-labelledby="account-password-h" className={styles.section}>
            <h2 id="account-password-h" className="t-title-section">Đổi mật khẩu</h2>
            <p className={`${styles.meta} t-meta`}>Đổi xong, mọi phiên đăng nhập khác (máy khác, trình duyệt khác) bị đăng xuất. Trình duyệt này vẫn đăng nhập.</p>
            <PasswordForm username={user?.username ?? ""} />
          </section>
        </div>
      </AccountArea>
    </PageLayout>
  );
}

function PasswordForm({ username }: { readonly username: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<FormError | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const doneRef = useRef<HTMLDivElement>(null);
  // 191 A11: khối báo nằm dưới form, cuộn cho thấy trọn.
  useEffect(() => {
    if (done) doneRef.current?.scrollIntoView({ block: "nearest" });
  }, [done]);
  const refs = { current: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null), confirm: useRef<HTMLInputElement>(null) };

  const fail = (e: FormError): void => {
    setDone(false);
    setError(e);
    if (e.field === "current" || e.field === "password" || e.field === "confirm") refs[e.field].current?.focus();
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (pending) return;
    const invalid = validatePasswordChange(current, next, confirm);
    if (invalid !== null) return fail(invalid);
    setError(null);
    setDone(false);
    setPending(true);
    const result = await putPassword(current, next);
    setPending(false);
    if (result.ok) {
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
      return;
    }
    // 401 giữa chừng đã được chuyển sang /login bởi cơ chế mất phiên; ở đây chỉ còn lỗi của form.
    fail(passwordChangeServerError(result.code, result.retryAfterSec));
  };

  return (
    <form className={styles.form} noValidate onSubmit={(e) => void submit(e)}>
      <input hidden readOnly autoComplete="username" value={username} aria-hidden="true" tabIndex={-1} />
      <TextField label="Mật khẩu hiện tại" type="password" value={current} onChange={setCurrent} testId="account-current-password" autoComplete="current-password" inputRef={refs.current} describedBy={error ? "account-password-error" : undefined} />
      <TextField label="Mật khẩu mới" hint="Ít nhất 10 ký tự, khác username và khác mật khẩu hiện tại." type="password" value={next} onChange={setNext} testId="account-new-password" autoComplete="new-password" inputRef={refs.password} />
      <TextField label="Nhập lại mật khẩu mới" type="password" value={confirm} onChange={setConfirm} testId="account-new-password-confirm" autoComplete="new-password" inputRef={refs.confirm} />
      {error ? <FormErrorNotice error={error} testId="account-password-error" id="account-password-error" /> : null}
      {done ? (
        <div ref={doneRef} className={styles.done}>
          <Notice variant="success" role="status" testId="account-password-done" flush>
            <p>Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất.</p>
            <p className="t-meta">Trình duyệt này vẫn đăng nhập. Máy và trình duyệt khác phải đăng nhập lại bằng mật khẩu mới.</p>
          </Notice>
        </div>
      ) : null}
      <div>
        <Button variant="primary" type="submit" data-testid="account-password-submit" disabled={pending} aria-busy={pending}>
          {pending ? "Đang đổi…" : "Đổi mật khẩu"}
        </Button>
      </div>
    </form>
  );
}
