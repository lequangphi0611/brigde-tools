import { useId } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { copyRoleOf, hostOfUrl } from "../../shared/github-hint.ts";
import { issueRefOfUrl } from "../../shared/issue-link.ts";
import { openIssueErrorCopy } from "./open-issue-error.ts";
import type { OpenIssue } from "./use-open-issue.ts";
import styles from "./OpenByLinkRow.module.css";

/**
 * Hàng dưới ô tìm khi ô đang là một link (192 AC-8, thay khối "Mở issue bằng URL" của 011): "Link issue <repo>#<số>" + nút "Mở issue";
 * lỗi hiện ngay đó. 117: câu lỗi theo vai trò (`useIsAdmin`, chưa biết phiên → member).
 */
export function OpenByLinkRow({ url, openIssue }: { readonly url: string; readonly openIssue: OpenIssue }) {
  const role = copyRoleOf(useIsAdmin());
  const { open, pending, failure } = openIssue;
  const errorId = useId();
  const ref = issueRefOfUrl(url);
  const copy = failure ? openIssueErrorCopy(failure.code, failure.reason, hostOfUrl(url), role) : null;
  return (
    <div className={styles.byLink} data-testid="open-issue-url">
      <div className={styles.row}>
        <p className="t-body" role="status">
          {pending ? "Đang lấy issue từ GitHub…" : <>Link issue <strong>{ref ?? "từ GitHub"}</strong></>}
        </p>
        <Button
          variant="primary"
          data-testid="open-issue-url-submit"
          disabled={pending}
          aria-busy={pending ? "true" : undefined}
          {...(copy ? { "aria-describedby": errorId } : {})}
          onClick={() => open(url)}
        >
          Mở issue
        </Button>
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
    </div>
  );
}
