import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../shared/ui/StatusBadge.tsx";
import { fetchGitHubLogin, githubLoginQueryKey, putGitHubLogin, type GitHubLoginView } from "./api.ts";
import { githubLoginCopy as copy } from "./account-github-copy.ts";
import { githubLoginSaveError, githubStatusView, recheckLogin } from "./account-github-logic.ts";
import type { FormError } from "./identity-copy.ts";
import { TextField } from "./TextField.tsx";
import styles from "./AccountGitHubLogin.module.css";

/** Mục "GitHub login" trên `/account` (104, D-6): login hiệu lực + nguồn, trạng thái khớp GitHub, sửa / dùng username / kiểm tra lại. */
export function AccountGitHubLogin() {
  // Ở cấp section (spec: section `aria-busy`); thân form dựng lại khi thiết lập đổi nên không giữ được trạng thái này.
  const [pending, setPending] = useState<Pending>(null);
  const query = useQuery({
    queryKey: githubLoginQueryKey,
    queryFn: async () => {
      const r = await fetchGitHubLogin();
      if (!r.ok) throw new Error(`github-login ${r.status}`);
      return r.data;
    },
  });
  return (
    <section aria-labelledby="account-github-h" className={styles.section} data-testid="account-github" aria-busy={pending !== null ? "true" : undefined}>
      <h2 id="account-github-h" className="t-title-section">{copy.title}</h2>
      <p className={`${styles.meta} t-meta`}>{copy.intro1}</p>
      <p className={`${styles.meta} t-meta`}>{copy.intro2}</p>
      {query.data !== undefined ? (
        // Dựng lại form (ô điền sẵn) khi thiết lập đã lưu đổi.
        <GitHubLoginBody key={`${query.data.source}:${query.data.login}`} view={query.data} pending={pending} setPending={setPending} />
      ) : query.isError ? (
        <Notice variant="error" role="alert" testId="account-github-load-error" flush actions={<Button data-testid="account-github-retry" onClick={() => void query.refetch()}>{copy.loadError.retry}</Button>}>
          <p>{copy.loadError.message}</p>
          <p className="t-meta">{copy.loadError.hint}</p>
        </Notice>
      ) : (
        <p className={`${styles.meta} t-meta`} data-testid="account-github-loading" aria-busy="true">{copy.loading}</p>
      )}
    </section>
  );
}

type Pending = "save" | "recheck" | null;

interface BodyProps {
  readonly view: GitHubLoginView;
  readonly pending: Pending;
  readonly setPending: (pending: Pending) => void;
}

function GitHubLoginBody({ view, pending, setPending }: BodyProps) {
  const client = useQueryClient();
  const [input, setInput] = useState(view.login);
  const [error, setError] = useState<{ readonly kind: "syntax" | "app"; readonly error: FormError } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const status = githubStatusView(view);
  const busy = pending !== null;

  const send = async (login: string | null, kind: Exclude<Pending, null>): Promise<void> => {
    if (busy) return;
    setError(null);
    setPending(kind);
    const result = await putGitHubLogin(login);
    setPending(null);
    if (result.ok) {
      client.setQueryData(githubLoginQueryKey, result.data);
      // Trang nền tảng không biết khoá query của tool: tải lại mọi query khác (chuông của tab này cập nhật ngay, D-5).
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== githubLoginQueryKey[0] || q.queryKey[1] !== githubLoginQueryKey[1] });
      return;
    }
    const failure = githubLoginSaveError(result.code);
    setError(failure);
    if (failure.kind === "syntax") inputRef.current?.focus();
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void send(input, "save");
  };

  return (
    <div className={styles.body}>
      <dl className={`${styles.facts} ${busy ? styles.dim : ""}`}>
        <dt className="t-label">{copy.loginLabel}</dt>
        <dd>
          <span className={styles.login} data-testid="account-github-login">{view.login}</span>{" "}
          <span className={`${styles.muted} t-meta`} data-testid="account-github-source" data-source={view.source}>{copy.source[view.source]}</span>
        </dd>
        <dt className="t-label">{copy.statusLabel}</dt>
        <dd className={styles.status} data-testid="account-github-status" data-state={view.status.state}>
          <StatusBadge tone={status.tone}>{status.badge}</StatusBadge>
          <span>{status.sentence}</span>
          {status.time !== null ? <span className={`${styles.muted} t-meta`}>{status.time}</span> : null}
        </dd>
      </dl>
      <div>
        <Button data-testid="account-github-recheck" disabled={busy} aria-busy={pending === "recheck"} onClick={() => void send(recheckLogin(view), "recheck")}>
          {pending === "recheck" ? copy.checking : copy.recheck}
        </Button>
      </div>
      <form className={styles.form} noValidate onSubmit={submit}>
        <TextField
          label={copy.inputLabel}
          hint={copy.inputHint}
          value={input}
          onChange={setInput}
          testId="account-github-input"
          autoComplete="off"
          inputRef={inputRef}
          disabled={busy}
          describedBy={error?.kind === "syntax" ? "account-github-error" : undefined}
        />
        {error?.kind === "syntax" ? (
          <Notice variant="error" role="alert" testId="account-github-error" id="account-github-error" data-kind="syntax" flush>
            <p>{error.error.message}</p>
          </Notice>
        ) : null}
        <div className={styles.actions}>
          <Button variant="primary" type="submit" data-testid="account-github-save" disabled={busy} aria-busy={pending === "save"}>
            {pending === "save" ? copy.saving : copy.save}
          </Button>
          {view.source === "custom" ? (
            <Button data-testid="account-github-use-username" disabled={busy} onClick={() => void send(null, "save")}>
              {copy.useUsername}
            </Button>
          ) : null}
        </div>
        {error?.kind === "app" ? (
          <Notice variant="error" role="alert" testId="account-github-error" id="account-github-error" data-kind="app" flush>
            <p>{error.error.message}</p>
            {error.error.hint !== undefined ? <p className="t-meta">{error.error.hint}</p> : null}
          </Notice>
        ) : null}
        {busy ? (
          <p className={`${styles.muted} t-meta`} role="status" data-testid="account-github-pending">{copy.pending}</p>
        ) : null}
      </form>
    </div>
  );
}
