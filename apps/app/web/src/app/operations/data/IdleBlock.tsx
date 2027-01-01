import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { IconCheck } from "../../../shared/ui/Icons.tsx";
import ops from "../Operations.module.css";
import type { DataOverviewDto, IdleBoardDto } from "./api.ts";
import styles from "./Data.module.css";
import { dataCopy } from "./data-copy.ts";
import { emptyIdle, idleRowView, isJapanese } from "./data-logic.ts";

const copy = dataCopy.idle;

interface IdleBlockProps {
  readonly boards: DataOverviewDto["boards"];
  readonly today: string;
  /** Câu kết quả của thao tác gần nhất; có câu mới thì focus về tiêu đề khối. */
  readonly result: string | null;
  readonly onRemove: (board: IdleBoardDto, opener: HTMLElement) => void;
}

/** Board không ai mở: bảng (màn hẹp: mỗi board một khối) hoặc câu nói vì sao chưa có. */
export function IdleBlock({ boards, today, result, onRemove }: IdleBlockProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (result !== null) heading.current?.focus();
  }, [result]);
  const empty = boards.idle.length === 0 ? emptyIdle(boards, today) : null;
  return (
    <section className={ops.section} aria-labelledby="data-idle-heading">
      <h2 id="data-idle-heading" ref={heading} tabIndex={-1} className="t-title-section">
        {copy.title}
      </h2>
      {result !== null ? (
        <p className={`${styles.result} t-body`} role="status" data-testid="data-removed">
          <IconCheck />
          <span>{result}</span>
        </p>
      ) : null}
      {empty !== null ? (
        <p className={`${ops.sub} t-body`} data-testid="data-idle-empty" data-reason={empty.reason}>
          {empty.text}
        </p>
      ) : (
        <>
          <p className={`${ops.sub} t-body`}>{copy.lead}</p>
          <table className={`${ops.table} ${ops.stack}`} data-testid="data-idle">
            <thead>
              <tr className="t-label">
                <th scope="col">{copy.columns.board}</th>
                <th scope="col" className={styles.colOpened}>{copy.columns.opened}</th>
                <th scope="col" className={styles.colHolding}>{copy.columns.holding}</th>
                <th scope="col" className={styles.colTranslated}>{copy.columns.translated}</th>
                <th scope="col" className={styles.colMembers}>{copy.columns.members}</th>
                <th scope="col" className={styles.colActions}>{copy.columns.actions}</th>
              </tr>
            </thead>
            <tbody className="t-body">
              {boards.idle.map((board) => (
                <IdleRow key={board.seq} board={board} today={today} onRemove={onRemove} />
              ))}
            </tbody>
          </table>
          <p className={`${ops.muted} ${ops.sub} t-meta`} data-testid="data-idle-note">
            {copy.costNote}
          </p>
        </>
      )}
    </section>
  );
}

function IdleRow({ board, today, onRemove }: { readonly board: IdleBoardDto; readonly today: string; readonly onRemove: IdleBlockProps["onRemove"] }) {
  const row = idleRowView(board, today);
  return (
    <tr data-testid="data-idle-board" data-seq={board.seq}>
      <th scope="row" className={ops.name}>
        <span className="t-body-strong" lang={isJapanese(row.name) ? "ja" : undefined}>
          {row.name}
        </span>
        <span className={`${ops.muted} ${ops.block} t-meta`}>{row.ref}</span>
      </th>
      <Cell label={copy.columns.opened} sub={row.openedSub}>{row.opened}</Cell>
      <Cell label={copy.columns.holding} sub={row.text}>{row.issues}</Cell>
      <Cell label={copy.columns.translated}>{row.translations}</Cell>
      <Cell label={copy.columns.members}>{row.members}</Cell>
      <Cell label={copy.columns.actions}>
        <span className={styles.rowActions}>
          {board.removable ? (
            <Button variant="ghost" flush="start" data-testid="data-idle-remove" aria-label={copy.removeLabel(row.name)} onClick={(e) => onRemove(board, e.currentTarget)}>
              {copy.remove}
            </Button>
          ) : (
            <span className={`${ops.muted} t-meta`} data-testid="data-config-note">
              {copy.configNote}
            </span>
          )}
        </span>
      </Cell>
    </tr>
  );
}

/** Ô của bảng: màn hẹp hiện kèm nhãn cột. */
function Cell({ label, sub, children }: { readonly label: string; readonly sub?: string; readonly children: ReactNode }) {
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
