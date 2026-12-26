import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { invalidField } from "../../ai-connection/ai-connection-logic.ts";
import { formatTime } from "../../../shared/lib/format-time.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { copy } from "./ai-settings-copy.ts";
import { appKeyBody, fetchModelsBody, keyErrorMessage, keyFormDefaults, modelsMessageView, stateTone, suggestionsOf, type ModelsMessageView } from "./ai-settings-logic.ts";
import { AiSettingsCallError, type AiAppKeyView, type AiAuthHeader, type AiConnectionCheck } from "./api.ts";
import { DeleteKeyConfirm } from "./DeleteKeyConfirm.tsx";
import { useConnectionCheck, useSaveAppKey } from "./use-ai-settings.ts";
import styles from "./AiSettingsBlock.module.css";

interface AppKeyBlockProps {
  /** Cha đặt `key` theo chữ ký key đã lưu: lưu/xoá xong thì form dựng lại (token trống, model và kiểu header theo giá trị mới). */
  readonly appKey: AiAppKeyView;
  /** 071 D-5: đang dùng API (LiteLLM) để dịch → "Xoá key" vô hiệu kèm câu giải thích (`ai-key-delete-blocked`). */
  readonly deleteBlocked: boolean;
  /** Vừa lưu xong (cha giữ, vì khối dựng lại sau khi lưu). */
  readonly saved: boolean;
  readonly onSavedChange: (saved: boolean) => void;
}

const AUTH_HEADERS: readonly AiAuthHeader[] = ["bearer", "x-api-key"];

/** Khối "Key của app": trạng thái (dạng che, model, kiểu header), form lưu/thay (token, model + gợi ý từ gateway, kiểu header), xoá có xác nhận. */
export function AppKeyBlock({ appKey, deleteBlocked, saved, onSavedChange }: AppKeyBlockProps) {
  const defaults = keyFormDefaults(appKey);
  const [token, setToken] = useState("");
  const [model, setModel] = useState(defaults.model);
  const [authHeader, setAuthHeader] = useState<AiAuthHeader>(defaults.authHeader);
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState<{ readonly message: ModelsMessageView; readonly outcome: AiConnectionCheck | null } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteSlot = useRef<HTMLSpanElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLInputElement>(null);
  const save = useSaveAppKey();
  const fetchModels = useConnectionCheck();

  const headingId = useId();
  const tokenId = useId();
  const tokenHintId = useId();
  const modelId = useId();
  const modelHintId = useId();
  const messageId = useId();
  const errorId = useId();
  const radioName = useId();
  const legendId = useId();
  const deleteBlockedId = useId();

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (save.isPending) return;
    onSavedChange(false);
    // `mutateAsync`: khối có thể đã dựng lại trước khi câu trả lời về, callback của `mutate` khi đó không chạy.
    save.mutateAsync(appKeyBody({ token, model, authHeader })).then(
      () => {
        setToken("");
        setError(null);
        onSavedChange(true);
      },
      (err: unknown) => {
        const code = err instanceof AiSettingsCallError ? err.code : "network";
        setError(code);
        const field = invalidField(code);
        if (field === "token") tokenRef.current?.focus();
        if (field === "model") modelRef.current?.focus();
      },
    );
  };

  const loadModels = (): void => {
    if (fetchModels.isPending) return;
    fetchModels.mutate(fetchModelsBody(token, authHeader), {
      onSuccess: (outcome) =>
        setModels({ message: modelsMessageView(outcome), outcome: outcome.result === "app_error" || outcome.result === "invalid_token" ? null : outcome }),
    });
  };

  const closeDelete = (): void => {
    setConfirmDelete(false);
    onSavedChange(false);
    deleteSlot.current?.querySelector<HTMLButtonElement>("button")?.focus();
  };

  // Lưu xong khối dữ kiện đã lưu có thể đẩy nút xuống khỏi khung nhìn: cuộn cho thấy câu báo (191 A5).
  const savedRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (saved) savedRef.current?.scrollIntoView({ block: "nearest" });
  }, [saved]);
  // 191 A6: lỗi của ô nào hiện ngay dưới ô đó; lỗi chung ở cạnh nút. Sửa ô thì xoá lỗi của ô.
  const errorField = invalidField(error);
  const errorLine =
    error !== null ? (
      <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="ai-key-error" data-error={error}>
        {keyErrorMessage(error, appKey.state)}
      </p>
    ) : null;
  const edited = (field: "token" | "model" | "authHeader"): void => {
    if (errorField === field) setError(null);
    onSavedChange(false);
  };
  const suggestions = suggestionsOf(models?.outcome ?? null);
  const message = models?.message;

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="ai-key-block">
      <div className={styles.head}>
        <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.key.title}</h2>
        <StatusBadge tone={stateTone(appKey.state)} data-testid="ai-key-state" data-state={appKey.state}>
          {copy.key.states[appKey.state]}
        </StatusBadge>
        {appKey.state !== "not_set" ? (
          <span ref={deleteSlot} className={styles.headAction}>
            <Button
              variant="secondary"
              onClick={() => {
                // Xoá xong khối dựng lại và `closeDelete` có thể không chạy: tắt "Đã lưu key." ngay từ đây.
                onSavedChange(false);
                setConfirmDelete(true);
              }}
              disabled={deleteBlocked}
              aria-describedby={deleteBlocked ? deleteBlockedId : undefined}
              data-testid="ai-key-delete"
            >
              {copy.key.delete}
            </Button>
          </span>
        ) : null}
      </div>
      <p className={`${styles.muted} t-meta`}>{copy.key.description}</p>
      <p className={`${styles.muted} t-meta`} data-testid="ai-key-shared-note">{copy.key.sharedNote}</p>
      {deleteBlocked && appKey.state !== "not_set" ? (
        <p id={deleteBlockedId} className={`${styles.muted} t-meta`} data-testid="ai-key-delete-blocked">{copy.key.deleteBlocked}</p>
      ) : null}
      {appKey.state !== "not_set" ? (
        <dl className={styles.facts}>
          <dt className="t-meta">{copy.key.key}</dt>
          <dd>
            <span className={styles.mono} data-testid="ai-key-masked">{appKey.masked}</span>
            {appKey.state === "needs_reentry" ? <span className={styles.warn}>{copy.key.keyUnreadable}</span> : null}
          </dd>
          <dt className="t-meta">{copy.key.model}</dt>
          <dd>
            <span className={styles.mono} data-testid="ai-key-model">{appKey.model}</span>
          </dd>
          <dt className="t-meta">{copy.key.authHeader}</dt>
          <dd data-testid="ai-key-auth-header" data-value={appKey.authHeader}>{copy.key.authHeaderValues[appKey.authHeader]}</dd>
          <dt className="t-meta">{copy.key.updated}</dt>
          <dd>{formatTime(appKey.updatedAt)}</dd>
        </dl>
      ) : null}
      <form className={styles.form} noValidate onSubmit={submit} data-testid="ai-key-form">
        <div className={styles.field}>
          <label htmlFor={tokenId} className="t-label">{copy.key.tokenLabels[appKey.state]}</label>
          <input
            ref={tokenRef}
            id={tokenId}
            type="password"
            autoComplete="off"
            spellCheck={false}
            className={`${styles.input} ${styles.mono} ${errorField === "token" ? styles.inputInvalid : ""}`}
            value={token}
            onChange={(e) => { setToken(e.target.value); setModels(null); edited("token"); }}
            aria-invalid={errorField === "token" ? "true" : undefined}
            aria-describedby={error !== null ? `${tokenHintId} ${errorId}` : tokenHintId}
            data-testid="ai-key-token-input"
          />
          {errorField === "token" ? errorLine : null}
          <p id={tokenHintId} className={`${styles.muted} t-meta`}>{copy.key.tokenHints[appKey.state]}</p>
        </div>
        <div className={styles.field}>
          <label htmlFor={modelId} className="t-label">{copy.key.modelLabel}</label>
          <div className={styles.row}>
            <input
              ref={modelRef}
              id={modelId}
              type="text"
              autoComplete="off"
              spellCheck={false}
              className={`${styles.input} ${styles.mono} ${errorField === "model" ? styles.inputInvalid : ""}`}
              value={model}
              onChange={(e) => { setModel(e.target.value); edited("model"); }}
              placeholder={copy.key.modelPlaceholder}
              aria-invalid={errorField === "model" ? "true" : undefined}
              aria-describedby={[modelHintId, message !== undefined ? messageId : null, errorField === "model" ? errorId : null].filter((x) => x !== null).join(" ")}
              data-testid="ai-key-model-input"
            />
            <Button variant="secondary" onClick={loadModels} disabled={fetchModels.isPending} aria-busy={fetchModels.isPending ? "true" : undefined} data-testid="ai-key-fetch-models">
              {fetchModels.isPending ? copy.key.fetchingModels : copy.key.fetchModels}
            </Button>
          </div>
          {errorField === "model" ? errorLine : null}
          <p id={modelHintId} className={`${styles.muted} t-meta`}>
            <span>{copy.key.modelRequired}</span> {copy.key.modelHint}
          </p>
          {message !== undefined ? (
            <p
              id={messageId}
              className={`${message.tone === "error" ? styles.error : message.tone === "warning" ? styles.warnText : styles.muted} t-meta`}
              role="status"
              data-testid="ai-key-models-message"
              data-result={message.result}
              data-tone={message.tone}
            >
              {message.strong !== undefined ? (
                <>
                  <strong>{message.strong}</strong> {message.text}
                </>
              ) : (
                message.text
              )}
            </p>
          ) : null}
          {suggestions.length > 0 ? (
            <ul className={styles.suggestions} aria-label={copy.key.suggestionsLabel} data-testid="ai-key-model-suggestions">
              {suggestions.map((id) => (
                <li key={id}>
                  <button type="button" className={styles.suggestion} data-model={id} aria-pressed={model === id ? "true" : "false"} onClick={() => { setModel(id); edited("model"); }}>
                    <span className={styles.check} aria-hidden="true">{model === id ? "✓" : ""}</span>
                    <span className={styles.suggestionText}>{id}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <fieldset className={styles.radios} aria-describedby={`${legendId}-hint`}>
          <legend id={legendId} className="t-label">{copy.key.authHeaderLegend}</legend>
          {AUTH_HEADERS.map((h) => (
            <label key={h} className={`${styles.radio} t-body`}>
              <input type="radio" name={radioName} value={h} checked={authHeader === h} onChange={() => { setAuthHeader(h); setModels(null); edited("authHeader"); }} data-testid={`ai-key-auth-header-${h}`} />
              {copy.key.authHeaderOptions[h]}
            </label>
          ))}
          <p id={`${legendId}-hint`} className={`${styles.muted} t-meta`}>{copy.key.authHeaderHint}</p>
        </fieldset>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={save.isPending} aria-busy={save.isPending ? "true" : undefined} data-testid="ai-key-save">
            {save.isPending ? copy.key.saving : copy.key.save}
          </Button>
          {saved ? <span ref={savedRef} className={`${styles.saved} t-meta`} role="status" data-testid="ai-key-saved">{copy.key.saved}</span> : null}
          {errorField === null ? errorLine : null}
        </div>
      </form>
      {confirmDelete ? <DeleteKeyConfirm onClose={closeDelete} /> : null}
    </section>
  );
}
