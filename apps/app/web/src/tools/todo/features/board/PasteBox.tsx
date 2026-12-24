import { useEffect, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { todoCopy } from "./copy.ts";
import styles from "./PasteBox.module.css";

interface PasteBoxProps {
  readonly titles: readonly string[];
  readonly onAdd: () => void;
  readonly onCancel: () => void;
}

/** Hỏi trước khi ghi nhiều việc từ một đoạn dán (146). Enter là thêm (nút "Thêm" nhận focus), Escape là huỷ. */
export function PasteBox({ titles, onAdd, onCancel }: PasteBoxProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Đoạn dán mới thay đoạn cũ thì nút "Thêm" nhận focus lại.
  useEffect(() => {
    boxRef.current?.querySelector("button")?.focus();
  }, [titles]);
  const question = todoCopy.pasteQuestion(titles.length);
  return (
    <div ref={boxRef} className={styles.box} role="group" aria-label={question} data-testid="todo-paste-confirm">
      <p className={`${styles.question} t-label`}>{question}</p>
      <ol className={`${styles.lines} t-meta`} data-testid="todo-paste-lines" tabIndex={0}>
        {titles.map((title, index) => (
          <li key={index}>{title}</li>
        ))}
      </ol>
      <div className={styles.actions}>
        <Button variant="primary" data-testid="todo-paste-add" onClick={onAdd}>
          {todoCopy.pasteAdd(titles.length)}
        </Button>
        <Button data-testid="todo-paste-cancel" onClick={onCancel}>
          {todoCopy.cancel}
        </Button>
      </div>
    </div>
  );
}
