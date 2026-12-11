import { useId, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { copy } from "./ai-settings-copy.ts";
import { blockedCheckView, checkBlockedReason, checkResultView, type AppCallFailure } from "./ai-settings-logic.ts";
import type { AiConnectionCheck, AiSettingsView } from "./api.ts";
import { useConnectionCheck } from "./use-ai-settings.ts";
import styles from "./AiSettingsBlock.module.css";

interface ConnectionCheckBlockProps {
  /** Cha đặt `key` theo chữ ký cấu hình đã lưu: cấu hình đổi thì kết quả cũ bỏ đi. */
  readonly view: AiSettingsView;
}

/** Khối "Kiểm thử kết nối": nút gọi `POST …/check` bằng cấu hình đã lưu; chưa đủ cấu hình thì nút vô hiệu, lý do hiện ngay (không gọi gateway). */
export function ConnectionCheckBlock({ view }: ConnectionCheckBlockProps) {
  const check = useConnectionCheck();
  const [last, setLast] = useState<{ readonly check: AiConnectionCheck | AppCallFailure; readonly at: Date } | null>(null);
  const headingId = useId();
  const resultId = useId();

  const blocked = checkBlockedReason(view);
  const keyModel = view.appKey.state === "not_set" ? null : view.appKey.model;
  const result = blocked !== null ? blockedCheckView(blocked) : last !== null ? checkResultView(last.check, keyModel, last.at) : null;

  const run = (): void => {
    if (check.isPending || blocked !== null) return;
    check.mutate({}, { onSuccess: (outcome) => setLast({ check: outcome.result === "invalid_token" ? { result: "app_error" } : outcome, at: new Date() }) });
  };

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="ai-check-block">
      <div className={styles.head}>
        <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.check.title}</h2>
      </div>
      <p className={`${styles.muted} t-meta`}>{copy.check.description}</p>
      <div className={styles.actions}>
        <Button
          variant="primary"
          onClick={run}
          disabled={blocked !== null || check.isPending}
          aria-busy={check.isPending ? "true" : undefined}
          aria-describedby={blocked !== null ? resultId : undefined}
          data-testid="ai-check-run"
        >
          {check.isPending ? copy.check.running : copy.check.run}
        </Button>
        {check.isPending ? <span className={`${styles.muted} t-meta`}>{copy.check.runningNote}</span> : null}
      </div>
      {result !== null ? (
        <Notice variant={result.tone} role="status" flush id={resultId} testId="ai-check-result" {...(result.title !== undefined ? { title: result.title } : {})} {...result.attrs}>
          {result.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </Notice>
      ) : null}
    </section>
  );
}
