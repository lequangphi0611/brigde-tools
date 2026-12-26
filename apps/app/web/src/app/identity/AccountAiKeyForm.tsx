import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { fetchModelsBody, keyBody, keyFormDefaults, modelsOutcome, suggestionsOf, type ModelsMessageView } from "../ai-connection/ai-connection-logic.ts";
import type { AiAuthHeader, AiConnectionCheck, AiKeyView } from "../ai-connection/ai-connection-types.ts";
import { aiKeyCopy } from "./account-ai-key-copy.ts";
import { invalidField, keyErrorMessage, modelsMessageView } from "./account-ai-key-logic.ts";
import { AccountAiKeyCallError } from "./api.ts";
import { useAccountAiKeyCheck, useSaveAccountAiKey } from "./use-account-ai-key.ts";
import styles from "./AccountAiKeyBlock.module.css";

interface AccountAiKeyFormProps {
  /** Cha đặt `key` theo chữ ký key đã lưu: lưu/xoá xong thì form dựng lại (token trống, model và kiểu header theo giá trị mới). */
  readonly aiKey: AiKeyView;
  /** Base URL của app chưa dùng được: "Lấy danh sách model" vô hiệu, lý do là Notice base URL (`noteId`). */
  readonly fetchBlocked: boolean;
  readonly noteId: string;
  /** Vừa lưu xong (cha giữ, vì form dựng lại sau khi lưu). */
  readonly saved: boolean;
  readonly onSavedChange: (saved: boolean) => void;
}

const AUTH_HEADERS: readonly AiAuthHeader[] = ["bearer", "x-api-key"];

/** Form lưu/thay key AI cá nhân (073): token (luôn trống), model + gợi ý từ LiteLLM, kiểu header. Cùng hành vi form key của app (068). */
export function AccountAiKeyForm({ aiKey, fetchBlocked, noteId, saved, onSavedChange }: AccountAiKeyFormProps) {
  const k = aiKeyCopy.key;
  const defaults = keyFormDefaults(aiKey);
  const [token, setToken] = useState("");
  const [model, setModel] = useState(defaults.model);
  const [authHeader, setAuthHeader] = useState<AiAuthHeader>(defaults.authHeader);
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState<{ readonly message: ModelsMessageView; readonly outcome: AiConnectionCheck | null } | null>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLInputElement>(null);
  const save = useSaveAccountAiKey();
  const fetchModels = useAccountAiKeyCheck();

  const tokenId = useId();
  const tokenHintId = useId();
  const modelId = useId();
  const modelHintId = useId();
  const messageId = useId();
  const errorId = useId();
  const radioName = useId();
  const legendId = useId();

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (save.isPending) return;
    onSavedChange(false);
    // `mutateAsync`: form có thể đã dựng lại trước khi câu trả lời về, callback của `mutate` khi đó không chạy.
    save.mutateAsync(keyBody({ token, model, authHeader })).then(
      () => {
        setToken("");
        if (tokenRef.current) tokenRef.current.value = "";
        setError(null);
        onSavedChange(true);
      },
      (err: unknown) => {
        const code = err instanceof AccountAiKeyCallError ? err.code : "network";
        setError(code);
        const field = invalidField(code);
        if (field === "token") tokenRef.current?.focus();
        if (field === "model") modelRef.current?.focus();
      },
    );
  };

  const loadModels = (): void => {
    if (fetchModels.isPending || fetchBlocked) return;
    fetchModels.mutate(fetchModelsBody(token, authHeader), {
      onSuccess: (outcome) => setModels({ message: modelsMessageView(outcome), outcome: modelsOutcome(outcome) }),
    });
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
      <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="account-ai-key-error" data-error={error}>
        {keyErrorMessage(error, aiKey.state)}
      </p>
    ) : null;
  const edited = (field: "token" | "model" | "authHeader"): void => {
    if (errorField === field) setError(null);
    onSavedChange(false);
  };
  const suggestions = suggestionsOf(models?.outcome ?? null);
  const message = models?.message;

  return (
    <form className={styles.form} noValidate onSubmit={submit} data-testid="account-ai-key-form">
      <div className={styles.field}>
        <label htmlFor={tokenId} className="t-label">{k.tokenLabels[aiKey.state]}</label>
        <input
          ref={tokenRef}
          id={tokenId}
          type="password"
          autoComplete="off"
          spellCheck={false}
          className={`${styles.input} ${styles.mono} ${errorField === "token" ? styles.inputInvalid : ""}`}
          // Không điều khiển (không `value`): React đồng bộ thuộc tính `value` của ô điều khiển vào HTML, token chưa lưu sẽ lộ trong DOM (AC-6).
          onChange={(e) => { setToken(e.target.value); setModels(null); edited("token"); }}
          aria-invalid={errorField === "token" ? "true" : undefined}
          aria-describedby={errorField === "token" ? `${tokenHintId} ${errorId}` : tokenHintId}
          data-testid="account-ai-key-token-input"
        />
        {errorField === "token" ? errorLine : null}
        <p id={tokenHintId} className={`${styles.muted} t-meta`}>{k.tokenHints[aiKey.state]}</p>
      </div>
      <div className={styles.field}>
        <label htmlFor={modelId} className="t-label">{k.modelLabel}</label>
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
            placeholder={k.modelPlaceholder}
            aria-invalid={errorField === "model" ? "true" : undefined}
            aria-describedby={[modelHintId, message !== undefined ? messageId : null, errorField === "model" ? errorId : null].filter((x) => x !== null).join(" ")}
            data-testid="account-ai-key-model-input"
          />
          <Button
            variant="secondary"
            onClick={loadModels}
            disabled={fetchBlocked || fetchModels.isPending}
            aria-busy={fetchModels.isPending ? "true" : undefined}
            aria-describedby={fetchBlocked ? noteId : undefined}
            data-testid="account-ai-key-fetch-models"
          >
            {fetchModels.isPending ? k.fetchingModels : k.fetchModels}
          </Button>
        </div>
        {errorField === "model" ? errorLine : null}
        <p id={modelHintId} className={`${styles.muted} t-meta`}>
          <span>{k.modelRequired}</span> {k.modelHint}
        </p>
        {message !== undefined ? (
          <p
            id={messageId}
            className={`${message.tone === "error" ? styles.error : message.tone === "warning" ? styles.warnText : styles.muted} t-meta`}
            role="status"
            data-testid="account-ai-key-models-message"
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
          <ul className={styles.suggestions} aria-label={k.suggestionsLabel} data-testid="account-ai-key-model-suggestions">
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
        <legend id={legendId} className="t-label">{k.authHeaderLegend}</legend>
        {AUTH_HEADERS.map((h) => (
          <label key={h} className={`${styles.radio} t-body`}>
            <input type="radio" name={radioName} value={h} checked={authHeader === h} onChange={() => { setAuthHeader(h); setModels(null); edited("authHeader"); }} data-testid={`account-ai-key-auth-header-${h}`} />
            {k.authHeaderOptions[h]}
          </label>
        ))}
        <p id={`${legendId}-hint`} className={`${styles.muted} t-meta`}>{k.authHeaderHint}</p>
      </fieldset>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={save.isPending} aria-busy={save.isPending ? "true" : undefined} data-testid="account-ai-key-save">
          {save.isPending ? k.saving : k.save}
        </Button>
        {saved ? <span ref={savedRef} className={`${styles.saved} t-meta`} role="status" data-testid="account-ai-key-saved">{k.saved}</span> : null}
        {errorField === null ? errorLine : null}
      </div>
    </form>
  );
}
