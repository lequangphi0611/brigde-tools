import { useId, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { Switch } from "../../../shared/ui/Switch.tsx";
import type { AiKeyView } from "../../ai-connection/ai-connection-types.ts";
import { sharedScopeCliNote } from "./ai-provider-logic.ts";
import { copy } from "./ai-settings-copy.ts";
import { AiSettingsCallError, type AiProviderId, type SharedKeyScopeView } from "./api.ts";
import { scopeBlockView, scopeDisplay, scopeErrorView, scopeNoAppKey, type ScopeErrorView } from "./shared-key-scope-logic.ts";
import { useSetSharedKeyScope, useSharedKeyScope } from "./use-ai-settings.ts";
import blockStyles from "./AiSettingsBlock.module.css";
import styles from "./SharedScopeBlock.module.css";

interface SharedScopeBlockProps {
  /** Key của app (đã tải cùng trang): chưa dùng được thì thêm dòng `ai-shared-scope-no-app-key`. */
  readonly appKey: AiKeyView;
  /** Cách gọi model đã lưu: Claude CLI thì nói rõ job tự dịch không dùng key của app (191 A7). */
  readonly provider: AiProviderId;
}

/**
 * Khối "Phạm vi key chung" (115 UI-1): mỗi tính năng của danh mục một công tắc, đổi là gửi ngay `PUT …/shared-key-scope`.
 * Query riêng: đang tải / lỗi tải chỉ trong khối này. `data-shared` = giá trị server đã lưu, `checked` = giá trị đang hiện.
 */
export function SharedScopeBlock({ appKey, provider }: SharedScopeBlockProps) {
  const query = useSharedKeyScope();
  const display = scopeDisplay(query.data, query.isError);
  const headingId = useId();
  const c = copy.sharedScope;
  const cliNote = sharedScopeCliNote(provider);

  return (
    <section className={blockStyles.block} aria-labelledby={headingId} data-testid="ai-shared-scope-block">
      <div className={blockStyles.head}>
        <h2 id={headingId} className={`${blockStyles.heading} t-title-section`}>{c.title}</h2>
      </div>
      {cliNote !== null ? <p className={`${styles.line} t-meta`} data-testid="ai-shared-scope-cli-note">{cliNote}</p> : null}
      {display.kind === "loading" ? (
        <p className={`${styles.line} t-meta`} role="status" aria-busy="true" data-testid="ai-shared-scope-loading">{c.loading}</p>
      ) : display.kind === "error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="ai-shared-scope-load-error"
          title={c.loadErrorTitle}
          actions={<Button data-testid="ai-shared-scope-retry" onClick={() => void query.refetch()}>{c.retry}</Button>}
        >
          <p>{c.loadErrorBody}</p>
        </Notice>
      ) : (
        <ScopeChoices view={display.view} noAppKey={scopeNoAppKey(appKey)} />
      )}
    </section>
  );
}

interface ScopeChoicesProps {
  readonly view: SharedKeyScopeView;
  readonly noAppKey: boolean;
}

function ScopeChoices({ view, noAppKey }: ScopeChoicesProps) {
  const set = useSetSharedKeyScope();
  const [error, setError] = useState<ScopeErrorView | null>(null);
  const lead1Id = useId();
  const lead2Id = useId();
  const errorId = useId();
  const rowId = useId();
  const c = copy.sharedScope;

  const pending = set.isPending ? (set.variables ?? null) : null;
  const v = scopeBlockView(view, pending);

  const toggle = (feature: string, shared: boolean): void => {
    if (set.isPending) return;
    setError(null);
    set.mutate(
      { feature, shared },
      {
        onSuccess: () => setError(null),
        onError: (err) => setError(scopeErrorView(feature, err instanceof AiSettingsCallError ? err.code : "network")),
      },
    );
  };

  const describedBy = [lead1Id, lead2Id, error !== null ? errorId : null].filter((x) => x !== null).join(" ");
  return (
    <>
      <p id={lead1Id} className={`${blockStyles.muted} t-meta`}>{c.lead1}</p>
      <p id={lead2Id} className={`${blockStyles.muted} t-meta`}>{c.lead2}</p>
      {noAppKey ? <p className={`${styles.warn} t-meta`} data-testid="ai-shared-scope-no-app-key">{c.noAppKey}</p> : null}
      <fieldset className={styles.choices} aria-busy={v.busy ? "true" : undefined} aria-describedby={describedBy}>
        <legend className="sr-only">{c.title}</legend>
        {v.rows.map((row, i) => (
          <label key={row.feature} className={styles.row} data-on={row.checked ? "true" : "false"} data-disabled={row.disabled ? "true" : "false"}>
            <Switch
              checked={row.checked}
              disabled={row.disabled}
              onChange={(e) => toggle(row.feature, e.currentTarget.checked)}
              aria-labelledby={`${rowId}-${i}-name`}
              {...(row.description !== null ? { "aria-describedby": `${rowId}-${i}-desc` } : {})}
              data-testid={`ai-shared-scope-${row.feature}`}
              data-shared={row.saved ? "on" : "off"}
            />
            <span className={styles.text}>
              <span id={`${rowId}-${i}-name`} className={`${styles.name} ${row.mono ? styles.mono : ""} t-body-strong`}>{row.label}</span>
              {row.description !== null ? <span id={`${rowId}-${i}-desc`} className={`${styles.desc} t-meta`}>{row.description}</span> : null}
            </span>
            <span className={styles.badge}>
              <StatusBadge tone={row.checked && !noAppKey ? "ok" : "neutral"} aria-hidden="true">{row.status}</StatusBadge>
            </span>
          </label>
        ))}
      </fieldset>
      {v.busy ? (
        <p className={`${styles.line} t-meta`} role="status">{c.saving}</p>
      ) : error !== null ? (
        <p id={errorId} className={`${blockStyles.error} t-meta`} role="alert" data-testid="ai-shared-scope-error" data-error={error.error} data-feature={error.feature}>
          {error.text}
        </p>
      ) : null}
    </>
  );
}
