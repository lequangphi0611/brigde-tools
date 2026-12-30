import { useEffect } from "react";
import { useCopy } from "../../../shared/lib/use-copy.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { composeCopy } from "./message-copy.ts";
import styles from "./AdminMessagesPage.module.css";

interface CopyButtonProps {
  readonly label: string;
  readonly testId: string;
  readonly text: string;
  readonly disabled?: boolean;
  /** Phần tử để chọn sẵn chữ khi clipboard bị chặn. Vắng thì hiện một ô chứa `text` rồi chọn sẵn. */
  readonly getTarget?: () => HTMLElement | null;
}

/** Nút chép kèm dòng báo (223): "Đã sao chép", hoặc chọn sẵn chữ và nhắc Ctrl+C khi không chép được (HTTP qua LAN). */
export function CopyButton({ label, testId, text, disabled = false, getTarget }: CopyButtonProps) {
  let box: HTMLTextAreaElement | null = null;
  const { state, copy, reset } = useCopy(() => getTarget?.() ?? null);
  useEffect(reset, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const ownBox = state === "fallback" && getTarget === undefined;
  return (
    <>
      <Button data-testid={testId} disabled={disabled} onClick={() => void copy(text)}>
        {label}
      </Button>
      <span className="t-meta" role="status">
        {state === "copied" ? composeCopy.copied : state === "fallback" ? composeCopy.copyFallback : ""}
      </span>
      {ownBox ? (
        <textarea
          className={styles.area}
          readOnly
          rows={3}
          value={text}
          aria-label={label}
          ref={(el) => {
            if (el !== null && el !== box) {
              box = el;
              el.select();
            }
          }}
        />
      ) : null}
    </>
  );
}
