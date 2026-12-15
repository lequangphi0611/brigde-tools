import { useId, useState } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Notice } from "../../shared/ui/Notice.tsx";
import type { AiConnectionCheck, AppCallFailure } from "../ai-connection/ai-connection-types.ts";
import { aiKeyCopy } from "./account-ai-key-copy.ts";
import { blockedCheckView, checkResultView, checkRunState, type AccountAiKeyView } from "./account-ai-key-logic.ts";
import { useAccountAiKeyCheck } from "./use-account-ai-key.ts";
import styles from "./AccountAiKeyBlock.module.css";

interface AccountAiKeyCheckProps {
  /** Cha đặt `key` theo chữ ký key + base URL của app: đổi thì kết quả cũ bỏ. */
  readonly view: AccountAiKeyView;
  /** `id` của Notice base URL: lý do vô hiệu khi base URL của app chưa dùng được. */
  readonly noteId: string;
}

/**
 * Phần "Kiểm thử key" (073): luôn `POST …/check {}` (key đã lưu). Base URL của app chưa dùng được → nút vô hiệu, lý do ở Notice base URL,
 * không có kết quả; key chưa có / cần nhập lại → nút vô hiệu, kết quả chặn hiện sẵn. Mở trang không gọi gateway.
 */
export function AccountAiKeyCheck({ view, noteId }: AccountAiKeyCheckProps) {
  const c = aiKeyCopy.check;
  const check = useAccountAiKeyCheck();
  const [last, setLast] = useState<{ readonly check: AiConnectionCheck | AppCallFailure; readonly at: Date } | null>(null);
  const headingId = useId();
  const resultId = useId();

  const state = checkRunState(view);
  const keyModel = view.key.state === "not_set" ? null : view.key.model;
  const result = state.kind === "key" ? blockedCheckView(state.reason) : state.kind === "ready" && last !== null ? checkResultView(last.check, keyModel, last.at) : null;
  const disabled = state.kind !== "ready" || check.isPending;
  const describedBy = state.kind === "base_url" ? noteId : state.kind === "key" ? resultId : undefined;

  const run = (): void => {
    if (check.isPending || state.kind !== "ready") return;
    check.mutate({}, { onSuccess: (outcome) => setLast({ check: outcome.result === "invalid_token" ? { result: "app_error" } : outcome, at: new Date() }) });
  };

  return (
    <div className={styles.checkPart} role="group" aria-labelledby={headingId}>
      <h3 id={headingId} className={`${styles.subheading} t-body-strong`}>{c.title}</h3>
      <p className={`${styles.muted} t-meta`}>{c.description}</p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={run} disabled={disabled} aria-busy={check.isPending ? "true" : undefined} aria-describedby={describedBy} data-testid="account-ai-key-check-run">
          {check.isPending ? c.running : c.run}
        </Button>
        {check.isPending ? <span className={`${styles.muted} t-meta`}>{c.runningNote}</span> : null}
      </div>
      {result !== null ? (
        <Notice variant={result.tone} role="status" flush id={resultId} testId="account-ai-key-check-result" {...(result.title !== undefined ? { title: result.title } : {})} {...result.attrs}>
          {result.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </Notice>
      ) : null}
    </div>
  );
}
