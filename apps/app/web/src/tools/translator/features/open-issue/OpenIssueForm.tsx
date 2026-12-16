import { useId, useState, type FormEvent } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { copyRoleOf, hostOfUrl } from "../../shared/github-hint.ts";
import { openIssueErrorCopy } from "./open-issue-error.ts";
import { useOpenIssue } from "./use-open-issue.ts";
import styles from "./OpenIssueForm.module.css";

const HINT = "Dán link issue từ board đang theo dõi, kể cả issue chưa có trong danh sách. App lấy nội dung mới nhất từ GitHub rồi mở trang issue.";
/** 117 (UI-1): câu gợi ý của member. */
const MEMBER_HINT = "Dán link issue từ board bạn được xem, kể cả issue chưa có trong danh sách. App lấy nội dung mới nhất từ GitHub rồi mở trang issue.";

/**
 * Ô nhập URL issue ở `/` (011): mở issue chỉ có mốc bằng cách lấy nội dung từ GitHub theo yêu cầu. 117: member có board xem được cũng
 * dùng (route `scoped`); câu gợi ý và câu lỗi theo vai trò (`useIsAdmin`, chưa biết phiên → member).
 */
export function OpenIssueForm() {
  const role = copyRoleOf(useIsAdmin());
  const [value, setValue] = useState("");
  const { open, reset, pending, failure } = useOpenIssue();
  const errorId = useId();
  const hintId = useId();
  // Host chỉ để hiện trong câu hướng dẫn: lấy từ URL đã gửi, không đổi theo từng lần gõ.
  const [sentHost, setSentHost] = useState("GH_HOST");

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    setSentHost(hostOfUrl(value));
    open(value);
  };
  const copy = failure ? openIssueErrorCopy(failure.code, failure.reason, sentHost, role) : null;

  return (
    <form noValidate data-testid="open-issue-url" className={styles.form} onSubmit={onSubmit}>
      <label htmlFor="open-issue-url-input" className="t-label">
        Mở issue bằng URL
      </label>
      <div className={styles.row}>
        <input
          id="open-issue-url-input"
          data-testid="open-issue-url-input"
          className={styles.input}
          type="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://…/owner/repo/issues/123"
          value={value}
          aria-invalid={copy ? "true" : undefined}
          aria-describedby={copy ? `${errorId} ${hintId}` : hintId}
          onChange={(e) => {
            setValue(e.target.value);
            if (failure) reset();
          }}
        />
        <Button type="submit" variant="primary" data-testid="open-issue-url-submit" disabled={pending} aria-busy={pending ? "true" : undefined}>
          Mở issue
        </Button>
        <span role="status" className={`${styles.status} t-meta`}>
          {pending ? "Đang lấy issue từ GitHub…" : ""}
        </span>
      </div>
      {failure && copy ? (
        <Notice
          variant="error"
          role="alert"
          testId="open-issue-url-error"
          id={errorId}
          data-error-code={failure.code}
          {...(failure.reason !== undefined ? { "data-reason": failure.reason } : {})}
        >
          <p className={`${styles.errorTitle} t-body-strong`}>
            <IconWarn />
            {copy.title}
          </p>
          <p className={`${styles.errorHint} t-meta`}>
            {copy.hint.map((part, i) => (part.code ? <code key={i}>{part.text}</code> : <span key={i}>{part.text}</span>))}
          </p>
        </Notice>
      ) : null}
      <p id={hintId} className={`${styles.hint} t-meta`}>
        {role === "admin" ? HINT : MEMBER_HINT}
      </p>
    </form>
  );
}
