import { useEffect, useRef, useState } from "react";
import { IconButton } from "../../../shared/ui/IconButton.tsx";
import { IconSearch, IconX } from "../../../shared/ui/Icons.tsx";
import { SEARCH_MAX_LENGTH } from "./search-param.ts";
import styles from "./IssueSearchBox.module.css";

/** Chờ người dùng ngừng gõ rồi mới cập nhật URL (spec 010 Q-4). */
export const SEARCH_DEBOUNCE_MS = 300;

interface IssueSearchBoxProps {
  /** `inbox` | `backlog`: tiền tố testid (`<prefix>-search-input`, `<prefix>-search-clear`). */
  readonly testIdPrefix: string;
  /** Từ khoá hiện có trên URL ("" khi không có). */
  readonly value: string;
  /** Từ khoá đã cắt khoảng trắng ("" = bỏ tìm). */
  readonly onCommit: (q: string) => void;
  /** Báo có từ khoá đã gõ mà chưa gửi (đang chờ debounce): trang có thể ngừng coi kết quả hiện tại là của từ khoá mới. */
  readonly onPendingChange?: (pending: boolean) => void;
}

/**
 * Ô "Tìm issue" dùng chung Inbox và Backlog. Gõ → `onCommit` sau 300 ms không gõ, Enter → ngay,
 * nút xoá → bỏ từ khoá và focus về ô. Không cập nhật giữa chừng khi đang composition (IME tiếng Nhật).
 */
export function IssueSearchBox({ testIdPrefix, value, onCommit, onPendingChange }: IssueSearchBoxProps) {
  const [text, setText] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const composing = useRef(false);
  const committed = useRef(value);
  const id = `${testIdPrefix}-search-input`;

  // URL đổi từ bên ngoài (Back, link, xoá lọc): ô theo URL. Giá trị do chính ô này vừa gửi thì bỏ qua.
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pending = text.trim() !== value.trim();
  useEffect(() => onPendingChange?.(pending), [pending, onPendingChange]);
  useEffect(() => () => onPendingChange?.(false), [onPendingChange]);

  const commit = (raw: string): void => {
    clearTimeout(timer.current);
    const next = raw.trim();
    if (next === committed.current) return;
    committed.current = next;
    onCommit(next);
  };
  const schedule = (raw: string): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(raw), SEARCH_DEBOUNCE_MS);
  };

  return (
    <div className={styles.group}>
      <label htmlFor={id} className="t-label">Tìm issue</label>
      <div className={styles.field}>
        <span className={styles.icon}><IconSearch /></span>
        <input
          ref={inputRef}
          id={id}
          data-testid={id}
          className={styles.input}
          type="search"
          maxLength={SEARCH_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          placeholder="Số issue (#123) hoặc tiêu đề"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (!composing.current) schedule(e.target.value);
          }}
          onCompositionStart={() => {
            composing.current = true;
            clearTimeout(timer.current);
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            schedule(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              commit(e.currentTarget.value);
            }
          }}
        />
        {text !== "" ? (
          <span className={styles.clear}>
            <IconButton
              label="Xoá từ khoá"
              data-testid={`${testIdPrefix}-search-clear`}
              onClick={() => {
                setText("");
                commit("");
                inputRef.current?.focus();
              }}
            >
              <IconX />
            </IconButton>
          </span>
        ) : null}
      </div>
    </div>
  );
}
