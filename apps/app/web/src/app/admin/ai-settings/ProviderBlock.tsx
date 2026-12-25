import { Fragment, useId, useState } from "react";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { copy } from "./ai-settings-copy.ts";
import { keepProviderError, PROVIDER_IDS, providerBlockView, providerErrorView, type ProviderErrorView } from "./ai-provider-logic.ts";
import { AiSettingsCallError, type AiProviderId, type AiProviderView } from "./api.ts";
import { useSelectProvider } from "./use-ai-settings.ts";
import blockStyles from "./AiSettingsBlock.module.css";
import styles from "./ProviderBlock.module.css";

interface ProviderBlockProps {
  readonly view: AiProviderView;
}

/** Đoạn copy có phần chữ đơn cách (tên lệnh) ở giữa; nối lại đúng nguyên văn. */
function WithCode({ text }: { readonly text: { readonly before: string; readonly code: string; readonly after: string } }) {
  return (
    <>
      {text.before}
      {text.code !== "" ? <span className={styles.mono}>{text.code}</span> : null}
      {text.after}
    </>
  );
}

/** Lệnh so bản dịch của hai cách (071), trang đặt trong phần "Bảo mật và kiểm tra nâng cao" (192). */
export function ParityHint() {
  return (
    <p className="t-meta">
      <WithCode text={copy.provider.parityHint} />
    </p>
  );
}

/**
 * Khối "Cách gọi model khi dịch" (071): chọn radio là gửi ngay một `PUT …/provider` (không xác nhận); badge giữ giá trị server đã lưu;
 * lỗi → về lựa chọn cũ + câu lỗi tại chỗ (giữ tới lần chọn kế tiếp, hoặc tới khi dữ liệu server làm câu lỗi cũ: `keepProviderError`).
 */
export function ProviderBlock({ view }: ProviderBlockProps) {
  const select = useSelectProvider();
  const [error, setError] = useState<ProviderErrorView | null>(null);
  // Dữ liệu server lần render trước: đổi theo `keepProviderError` thì xoá câu lỗi ngay trong render (không `useEffect`).
  const [seenView, setSeenView] = useState(view);
  if (seenView !== view) {
    setSeenView(view);
    if (error !== null && !keepProviderError(seenView, view)) setError(null);
  }
  const headingId = useId();
  const leadId = useId();
  const errorId = useId();
  const unavailableId = useId();
  const descId = useId();
  const cliNoteId = useId();

  const pending = select.isPending ? (select.variables ?? null) : null;
  const v = providerBlockView(view, pending);

  const choose = (id: AiProviderId): void => {
    if (select.isPending || id === view.provider) return;
    setError(null);
    select.mutate(id, {
      onSuccess: () => setError(null),
      onError: (err) => setError(err instanceof AiSettingsCallError ? providerErrorView(err.code, err.reason) : providerErrorView("network", undefined)),
    });
  };

  return (
    <section className={blockStyles.block} aria-labelledby={headingId} data-testid="ai-provider-block">
      <div className={blockStyles.head}>
        <h2 id={headingId} className={`${blockStyles.heading} t-title-section`}>{copy.provider.title}</h2>
        <StatusBadge tone={v.badge.tone} data-testid="ai-provider-state" data-value={v.badge.value}>{v.badge.text}</StatusBadge>
      </div>
      {v.warning !== null ? (
        <Notice variant="warning" role="status" flush testId="ai-provider-warning" data-reason={v.warning.reason} title={v.warning.title}>
          <p className="t-meta">{v.warning.first} {v.warning.common}</p>
        </Notice>
      ) : null}
      <p id={leadId} className={`${blockStyles.muted} t-meta`}>{copy.provider.lead}</p>
      <fieldset className={styles.choices} aria-busy={v.busy ? "true" : undefined} aria-describedby={error !== null ? `${leadId} ${errorId}` : leadId}>
        <legend className="sr-only">{copy.provider.title}</legend>
        {PROVIDER_IDS.map((id) => {
          const unavailable = id === "anthropic-api" ? v.unavailable : null;
          const describedBy = [`${descId}-${id}`, id === "claude-cli" ? cliNoteId : null, unavailable !== null ? unavailableId : null].filter((x) => x !== null).join(" ");
          return (
            <Fragment key={id}>
              <label className={styles.choice} data-selected={v.checked === id ? "true" : "false"} data-disabled={v.disabled[id] ? "true" : "false"}>
                <input
                  type="radio"
                  name="ai-provider"
                  value={id}
                  checked={v.checked === id}
                  disabled={v.disabled[id]}
                  onChange={() => choose(id)}
                  aria-describedby={describedBy}
                  data-testid={`ai-provider-option-${id}`}
                />
                <span className={styles.text}>
                  <span className={`${styles.name} t-body-strong`}>{copy.provider.names[id]}</span>
                  <span id={`${descId}-${id}`} className={`${styles.desc} t-meta`}>
                    <WithCode text={copy.provider.descriptions[id]} />
                  </span>
                  {unavailable !== null ? (
                    <span id={unavailableId} className={`${styles.desc} t-meta`} data-testid="ai-provider-unavailable" data-reason={unavailable.reason}>
                      {unavailable.text}
                    </span>
                  ) : null}
                </span>
              </label>
              {id === "claude-cli" ? (
                <p id={cliNoteId} className={`${styles.note} t-meta`} data-testid="ai-provider-cli-note">{copy.provider.cliNote}</p>
              ) : null}
            </Fragment>
          );
        })}
      </fieldset>
      {v.busy ? (
        <p className={`${styles.line} t-meta`} role="status">{copy.provider.pending}</p>
      ) : error !== null ? (
        <p id={errorId} className={`${blockStyles.error} t-meta`} role="alert" data-testid="ai-provider-error" data-error={error.error} {...(error.reason !== undefined ? { "data-reason": error.reason } : {})}>
          {error.text}
        </p>
      ) : null}
    </section>
  );
}
