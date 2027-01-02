import type { Ref } from "react";
import { scanCopy } from "../../../tools/translator/features/board-scan/index.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import ops from "../Operations.module.css";
import type { DataOverviewDto, IdleBoardDto } from "./api.ts";
import { BoardNameCell, Cell, RemoveOrNote, ResultLine } from "./BoardCells.tsx";
import styles from "./Data.module.css";
import { dataCopy } from "./data-copy.ts";
import { emptyIdle, idleRowView, type BoardResult } from "./data-logic.ts";

const copy = dataCopy.idle;

interface IdleBlockProps {
  readonly boards: DataOverviewDto["boards"];
  readonly today: string;
  readonly headingRef: Ref<HTMLHeadingElement>;
  readonly result: BoardResult | null;
  readonly onPause: (board: IdleBoardDto, opener: HTMLElement) => void;
  readonly onRemove: (board: IdleBoardDto, opener: HTMLElement) => void;
}

/** Board không ai mở: bảng (màn hẹp: mỗi board một khối) hoặc câu nói vì sao chưa có. */
export function IdleBlock({ boards, today, headingRef, result, onPause, onRemove }: IdleBlockProps) {
  const empty = boards.idle.length === 0 ? emptyIdle(boards, today) : null;
  return (
    <section className={ops.section} aria-labelledby="data-idle-heading">
      <h2 id="data-idle-heading" ref={headingRef} tabIndex={-1} className="t-title-section">
        {copy.title}
      </h2>
      <ResultLine result={result} />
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
                <IdleRow key={board.seq} board={board} today={today} onPause={onPause} onRemove={onRemove} />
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

function IdleRow({ board, today, onPause, onRemove }: Pick<IdleBlockProps, "today" | "onPause" | "onRemove"> & { readonly board: IdleBoardDto }) {
  const row = idleRowView(board, today);
  return (
    <tr data-testid="data-idle-board" data-seq={board.seq}>
      <BoardNameCell name={row.name} boardRef={row.ref} />
      <Cell label={copy.columns.opened} sub={row.openedSub}>{row.opened}</Cell>
      <Cell label={copy.columns.holding} sub={row.text}>{row.issues}</Cell>
      <Cell label={copy.columns.translated}>{row.translations}</Cell>
      <Cell label={copy.columns.members}>{row.members}</Cell>
      <Cell label={copy.columns.actions}>
        <span className={styles.rowActions}>
          <Button data-testid="data-idle-pause" aria-label={scanCopy.pauseLabel(row.name)} onClick={(e) => onPause(board, e.currentTarget)}>
            {scanCopy.pause}
          </Button>
          <RemoveOrNote removable={board.removable} testId="data-idle-remove" label={copy.removeLabel(row.name)} onRemove={(opener) => onRemove(board, opener)} />
        </span>
      </Cell>
    </tr>
  );
}
