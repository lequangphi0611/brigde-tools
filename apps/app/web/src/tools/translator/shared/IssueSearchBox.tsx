import { useEffect, useRef, useState } from "react";
import { IconButton } from "../../../shared/ui/IconButton.tsx";
import { IconSearch, IconX } from "../../../shared/ui/Icons.tsx";
import { isLink } from "./issue-link.ts";
import { clampSearchText, SEARCH_MAX_LENGTH } from "./search-param.ts";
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
  readonly placeholder?: string;
  /**
   * Ô nhận thêm link issue (192): link không dùng làm từ khoá, được báo lên để hiện hàng "Mở issue" (`null` = ô không còn là link);
   * Enter thì mở luôn.
   */
  readonly link?: { readonly onChange: (url: string | null) => void; readonly onOpen: (url: string) => void };
}

/**
 * Ô "Tìm issue" dùng chung Inbox và Backlog. Gõ → `onCommit` sau 300 ms không gõ, Enter → ngay,
 * nút xoá → bỏ từ khoá và focus về ô. Không cập nhật giữa chừng khi đang composition (IME tiếng Nhật).
 */
export function IssueSearchBox({ testIdPrefix, value, onCommit, placeholder = "Số issue (#123) hoặc tiêu đề", link }: IssueSearchBoxProps) {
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
      link?.onChange(null);
    }
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const commit = (raw: string): void => {
    clearTimeout(timer.current);
    const next = clampSearchText(raw.trim());
    if (next === committed.current) return;
    committed.current = next;
    onCommit(next);
  };
  const schedule = (raw: string): void => {
    clearTimeout(timer.current);
    if (link !== undefined && isLink(raw)) return;
    timer.current = setTimeout(() => commit(raw), SEARCH_DEBOUNCE_MS);
  };

  return (
    <div className={styles.group}>
      <label htmlFor={id} className="sr-only">Tìm issue</label>
      <div className={styles.field}>
        <span className={styles.icon}><IconSearch /></span>
        <input
          ref={inputRef}
          id={id}
          data-testid={id}
          className={styles.input}
          type="search"
          {...(link === undefined ? { maxLength: SEARCH_MAX_LENGTH } : {})}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            link?.onChange(isLink(e.target.value) ? e.target.value.trim() : null);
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
              if (link !== undefined && isLink(e.currentTarget.value)) return link.onOpen(e.currentTarget.value.trim());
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
                link?.onChange(null);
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
