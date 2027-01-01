import { Link } from "@tanstack/react-router";
import type { Ref } from "react";
import { scanCopy, type BoardScanAction } from "../../../tools/translator/features/board-scan/index.ts";
import { SCAN_BADGE } from "../../../tools/translator/shared/board-scan.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import ops from "../Operations.module.css";
import type { PausedBoardDto } from "./api.ts";
import { BoardNameCell, Cell, RemoveOrNote, ResultLine } from "./BoardCells.tsx";
import styles from "./Data.module.css";
import { dataCopy } from "./data-copy.ts";
import { pausedRowView, showPausedLead, type BoardResult } from "./data-logic.ts";

const copy = dataCopy.paused;
const columns = dataCopy.idle.columns;

interface PausedBlockProps {
  readonly boards: readonly PausedBoardDto[];
  readonly headingRef: Ref<HTMLHeadingElement>;
  readonly result: BoardResult | null;
  readonly onScan: (action: BoardScanAction, board: PausedBoardDto, opener: HTMLElement) => void;
  readonly onRemove: (board: PausedBoardDto, opener: HTMLElement) => void;
}

/** Board đang tạm dừng quét, hoặc chờ quét bù (018). Nơi dùng chỉ vẽ khi có board. */
export function PausedBlock({ boards, headingRef, result, onScan, onRemove }: PausedBlockProps) {
  return (
    <section className={ops.section} aria-labelledby="data-paused-heading">
      <h2 id="data-paused-heading" ref={headingRef} tabIndex={-1} className="t-title-section">
        {copy.title}
      </h2>
      <ResultLine result={result} />
      {showPausedLead(boards) ? <p className={`${ops.sub} t-body`}>{copy.lead}</p> : null}
      <table className={`${ops.table} ${ops.stack}`} data-testid="data-paused">
        <thead>
          <tr className="t-label">
            <th scope="col">{columns.board}</th>
            <th scope="col" className={styles.colStatus}>{copy.status}</th>
            <th scope="col" className={styles.colHolding}>{columns.holding}</th>
            <th scope="col" className={styles.colMembers}>{columns.members}</th>
            <th scope="col" className={styles.colActions}>{columns.actions}</th>
          </tr>
        </thead>
        <tbody className="t-body">
          {boards.map((board) => (
            <PausedRow key={board.seq} board={board} onScan={onScan} onRemove={onRemove} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function PausedRow({ board, onScan, onRemove }: Pick<PausedBlockProps, "onScan" | "onRemove"> & { readonly board: PausedBoardDto }) {
  const row = pausedRowView(board);
  const badge = SCAN_BADGE[row.state];
  const action: BoardScanAction = row.state === "paused" ? "resume" : "pause";
  const { before, after } = scanCopy.catchingUpData;
  return (
    <tr data-testid="data-paused-board" data-seq={board.seq} data-state={row.state}>
      <BoardNameCell name={row.name} boardRef={row.ref} />
      <Cell label={copy.status}>
        <span className={styles.state}>
          <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>
          <span className={`${ops.muted} t-meta`}>
            {row.since ?? (
              <>
                {before}
                <Link to="/status">{scanCopy.statusLink}</Link>
                {after}
              </>
            )}
          </span>
        </span>
      </Cell>
      <Cell label={columns.holding} sub={row.text}>{row.issues}</Cell>
      <Cell label={columns.members}>{row.members}</Cell>
      <Cell label={columns.actions}>
        <span className={styles.rowActions}>
          <Button
            key={action}
            data-testid={`data-paused-${action}`}
            aria-label={action === "resume" ? scanCopy.resumeLabel(row.name) : scanCopy.pauseLabel(row.name)}
            onClick={(e) => onScan(action, board, e.currentTarget)}
          >
            {action === "resume" ? scanCopy.resume : scanCopy.pause}
          </Button>
          <RemoveOrNote removable={board.removable} testId="data-paused-remove" label={copy.removeLabel(row.name)} onRemove={(opener) => onRemove(board, opener)} />
        </span>
      </Cell>
    </tr>
  );
}
