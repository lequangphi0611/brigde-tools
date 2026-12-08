import { useEffect, useId, useRef, useState } from "react";
import { IconChevron } from "../../../shared/ui/Icons.tsx";
import type { ViewingProjectSelection } from "./use-select-viewing-project.ts";
import styles from "./ViewingProjectSelect.module.css";

interface ViewingProjectOption {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
  /** Số issue chưa đọc trên board của project (048). */
  readonly unreadCount: number;
}

interface ViewingProjectSelectProps {
  /** `data-testid` của nút mở bảng: `inbox-project-select` / `backlog-project-select`. */
  readonly testId: string;
  readonly label: string;
  readonly projects: readonly ViewingProjectOption[];
  /** Project đang xem hiệu lực theo dữ liệu server. */
  readonly selectedSeq: number | undefined;
  /** Kết quả `useSelectViewingProject()` của trang (trang cần `pending` để tạm ẩn danh sách của project cũ). */
  readonly selection: ViewingProjectSelection;
}

const optionLabel = (p: ViewingProjectOption): string => (p.title !== null && p.title.trim() !== "" ? p.title : `${p.owner}/${p.number}`);

/**
 * Bộ chọn project đang xem (048), dùng chung Inbox và Backlog. Chỉ hiện khi có ≥ 2 project xem được. Nút gọn mở bảng thẻ
 * (popover `role="dialog"`) với radio thật cho từng project. Giá trị lấy từ server (không từ URL); trong lúc `PUT` đang chạy
 * radio `disabled` và bảng `aria-busy`; thành công thì đóng bảng và trả focus về nút.
 */
export function ViewingProjectSelect({ testId, label, projects, selectedSeq, selection }: ViewingProjectSelectProps) {
  const { select, pending, pendingSeq, error, resetError } = selection;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const wasPending = useRef(false);
  const labelId = useId();

  const close = (): void => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (open) pickerRef.current?.querySelector<HTMLInputElement>("input[type=radio]:checked")?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    const onPointer = (e: PointerEvent): void => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  useEffect(() => {
    if (wasPending.current && !pending && error === null && open) close();
    wasPending.current = pending;
  }, [pending, error, open]);

  if (projects.length < 2) return null;
  const shown = pendingSeq ?? selectedSeq;
  const current = projects.find((p) => p.seq === selectedSeq);
  return (
    <div className={styles.group} ref={rootRef}>
      <span className="t-label" id={labelId}>{label}</span>
      <div className={styles.anchor}>
        <button
          ref={buttonRef}
          type="button"
          id={testId}
          data-testid={testId}
          className={styles.trigger}
          aria-labelledby={`${labelId} ${testId}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            if (!open) resetError();
            setOpen(!open);
          }}
        >
          <span>{current ? optionLabel(current) : "—"}</span>
          <IconChevron />
        </button>
        {open ? (
          <div ref={pickerRef} className={styles.picker} role="dialog" aria-label="Chọn project" aria-busy={pending ? "true" : undefined} data-testid="viewing-project-picker">
            <div role="radiogroup" aria-label="Project" className={styles.options}>
              {projects.map((p) => (
                <label key={p.seq} className={styles.card} data-testid="viewing-project-option" data-seq={p.seq} data-checked={shown === p.seq}>
                  <input
                    type="radio"
                    name="viewing-project"
                    className={styles.radio}
                    value={p.seq}
                    checked={shown === p.seq}
                    disabled={pending}
                    onChange={() => select(p.seq)}
                    onClick={() => {
                      if (p.seq === selectedSeq && !pending) close();
                    }}
                  />
                  <span className={styles.text}>
                    <span className={styles.name}>{optionLabel(p)}</span>
                    <span className={`${styles.ref} t-meta`} data-testid="viewing-project-option-ref">{`${p.owner}/${p.number}`}</span>
                  </span>
                  {p.unreadCount > 0 ? <span className={styles.unread} data-testid="viewing-project-unread">{p.unreadCount}</span> : null}
                </label>
              ))}
            </div>
            {error !== null ? <p className={`${styles.error} t-meta`} role="alert" data-testid="viewing-project-error">{error}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
