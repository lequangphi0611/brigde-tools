import type { ReactNode } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { IconCheck } from "../../../shared/ui/Icons.tsx";
import ops from "../Operations.module.css";
import styles from "./Data.module.css";
import { dataCopy } from "./data-copy.ts";
import { isJapanese, type BoardResult } from "./data-logic.ts";

/** Phần chung của bảng board không ai mở và bảng board đang tạm dừng. */
export function BoardNameCell({ name, boardRef }: { readonly name: string; readonly boardRef: string }) {
  return (
    <th scope="row" className={ops.name}>
      <span className="t-body-strong" lang={isJapanese(name) ? "ja" : undefined}>
        {name}
      </span>
      <span className={`${ops.muted} ${ops.block} t-meta`}>{boardRef}</span>
    </th>
  );
}

/** Ô của bảng: màn hẹp hiện kèm nhãn cột. */
export function Cell({ label, sub, children }: { readonly label: string; readonly sub?: string; readonly children: ReactNode }) {
  return (
    <td className={ops.cell}>
      <span className={`${ops.toolLabel} t-meta`}>{label}</span>
      <span className={ops.value}>
        {children}
        {sub !== undefined ? <span className={`${ops.muted} ${ops.block} t-meta`}>{sub}</span> : null}
      </span>
    </td>
  );
}

interface RemoveOrNoteProps {
  readonly removable: boolean;
  readonly testId: string;
  readonly label: string;
  readonly onRemove: (opener: HTMLElement) => void;
}

/** Nút gỡ, hoặc chữ "Gỡ trong file cấu hình" cho board khai trong `config.json`. */
export function RemoveOrNote({ removable, testId, label, onRemove }: RemoveOrNoteProps) {
  return removable ? (
    <Button variant="ghost" flush="start" data-testid={testId} aria-label={label} onClick={(e) => onRemove(e.currentTarget)}>
      {dataCopy.idle.remove}
    </Button>
  ) : (
    <span className={`${ops.muted} t-meta`} data-testid="data-config-note">
      {dataCopy.idle.configNote}
    </span>
  );
}

export function ResultLine({ result }: { readonly result: BoardResult | null }) {
  return result === null ? null : (
    <p className={`${styles.result} t-body`} role="status" data-testid={result.kind === "removed" ? "data-removed" : "data-scan-result"}>
      <IconCheck />
      <span>{result.text}</span>
    </p>
  );
}
