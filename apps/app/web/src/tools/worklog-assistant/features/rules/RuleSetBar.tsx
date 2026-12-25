import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPlus, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { OpenActiveLink } from "./OpenActiveLink.tsx";
import { MAX_RULE_SETS, type SetBarModel, type SetOpError } from "./rule-sets-logic.ts";
import { setCopy } from "./rules-copy.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./RuleSetBar.module.css";

interface RuleSetBarProps {
  readonly model: SetBarModel;
  /** Bộ đang xem (`value` của ô chọn). */
  readonly viewedId: number;
  /** Đang lưu form hoặc đang chạy một thao tác bộ: cả thanh vô hiệu. */
  readonly busy: boolean;
  readonly activating: boolean;
  /** Lỗi của "Dùng bộ này" (lỗi trong hộp thoại hiện trong hộp). */
  readonly error: SetOpError | null;
  readonly idBase: string;
  readonly onPick: (id: number) => void;
  readonly onActivate: () => void;
  readonly onNew: () => void;
  readonly onRename: () => void;
  readonly onDelete: () => void;
  readonly onOpenActive: () => void;
}

/** `id` các phần tử của thanh (focus sau hộp thoại / thao tác). */
export const setBarIds = (idBase: string) => ({
  select: `${idBase}-set-select`,
  newSet: `${idBase}-set-new`,
  rename: `${idBase}-set-rename`,
  delete: `${idBase}-set-delete`,
  activate: `${idBase}-set-activate`,
});

/**
 * Thanh chọn bộ (094 mục UI): nhãn + `select` gốc (`value` = id) + badge "Đang dùng" (trong `status`) hoặc "Dùng bộ này"; bên phải "Bộ mới",
 * "Đổi tên", "Xoá bộ"; câu dưới thanh (nghĩa của bộ đang dùng, lý do vô hiệu); dòng lỗi `alert` luôn có trong DOM.
 */
export function RuleSetBar({ model, viewedId, busy, activating, error, idBase, onPick, onActivate, onNew, onRename, onDelete, onOpenActive }: RuleSetBarProps) {
  const ids = setBarIds(idBase);
  const labelId = `${idBase}-set-label`;
  const hintId = `${idBase}-set-delete-hint`;
  const fullId = `${idBase}-sets-full`;
  return (
    <div className={styles.bar} role="group" aria-labelledby={labelId} data-testid="worklog-rules-sets">
      <div className={styles.row}>
        <div className={styles.pick}>
          <label id={labelId} htmlFor={ids.select} className="t-label">
            {setCopy.bar.label}
          </label>
          <select
            id={ids.select}
            className={`${styles.select} t-body`}
            value={String(viewedId)}
            disabled={busy}
            data-testid="worklog-rules-set-select"
            onChange={(e) => onPick(Number(e.target.value))}
          >
            {model.options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.text}
              </option>
            ))}
          </select>
          <span className={styles.status} role="status">
            {model.viewedActive ? (
              <StatusBadge tone="ok" data-testid="worklog-rules-set-active-badge">
                {setCopy.bar.activeBadge}
              </StatusBadge>
            ) : null}
          </span>
          {model.showActivate ? (
            <Button
              variant="secondary"
              id={ids.activate}
              data-testid="worklog-rules-set-activate"
              disabled={busy}
              aria-busy={activating ? "true" : undefined}
              onClick={onActivate}
            >
              {activating ? setCopy.bar.activating : setCopy.bar.activate}
            </Button>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            id={ids.newSet}
            data-testid="worklog-rules-set-new"
            disabled={busy || model.full}
            aria-describedby={model.full ? fullId : undefined}
            onClick={onNew}
          >
            <IconPlus />
            {setCopy.bar.newSet}
          </Button>
          <Button variant="secondary" id={ids.rename} data-testid="worklog-rules-set-rename" disabled={busy || model.renameDisabled} onClick={onRename}>
            {setCopy.bar.rename}
          </Button>
          <Button
            variant="secondary"
            id={ids.delete}
            data-testid="worklog-rules-set-delete"
            disabled={busy || model.deleteDisabled}
            aria-describedby={model.deleteHint ? hintId : undefined}
            onClick={onDelete}
          >
            {setCopy.bar.delete}
          </Button>
        </div>
      </div>
      {model.note !== null || model.deleteHint || model.full ? (
        <div className={styles.notes}>
          {model.note !== null ? <p className={`${styles.muted} t-meta`}>{model.note}</p> : null}
          {model.deleteHint ? (
            <p id={hintId} className={`${styles.muted} t-meta`} data-testid="worklog-rules-set-delete-hint">
              {setCopy.bar.deleteHint}
            </p>
          ) : null}
          {model.full ? (
            <p id={fullId} className={`${styles.muted} t-meta`} data-testid="worklog-rules-sets-full">
              {setCopy.bar.full(MAX_RULE_SETS)}
            </p>
          ) : null}
        </div>
      ) : null}
      <div role="alert" className={styles.error}>
        {error !== null ? <SetErrorLine error={error} onOpenActive={onOpenActive} /> : null}
      </div>
    </div>
  );
}

/** Dòng lỗi thao tác bộ (`worklog-rules-set-error`), 404 kèm link "Mở bộ đang dùng". Dùng ở thanh và trong hộp thoại. */
export function SetErrorLine({ error, onOpenActive }: { readonly error: SetOpError; readonly onOpenActive: () => void }) {
  return (
    <>
      <p className={`${styles.errorText} t-meta`} data-testid="worklog-rules-set-error" data-error={error.code}>
        <IconWarn />
        <span>{error.text}</span>
      </p>
      {error.openActive ? <OpenActiveLink variant="ghost" onClick={onOpenActive} /> : null}
    </>
  );
}
