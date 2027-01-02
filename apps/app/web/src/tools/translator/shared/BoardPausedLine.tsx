import { Link } from "@tanstack/react-router";
import { useIsAdmin } from "../../../shared/api/viewer-role.ts";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { BOARD_PAUSED_LINK, boardPausedLine, type BoardScanDto } from "./board-scan.ts";
import styles from "./BoardPausedLine.module.css";

interface BoardPausedLineProps {
  readonly testId: "inbox-board-paused" | "backlog-board-paused";
  readonly scan: BoardScanDto | undefined;
}

/** Một dòng giữa bộ lọc và danh sách: board này không được quét, nội dung có thể đã cũ (018 AC-15). */
export function BoardPausedLine({ testId, scan }: BoardPausedLineProps) {
  const isAdmin = useIsAdmin();
  const view = boardPausedLine(scan, isAdmin);
  if (view === null) return null;
  return (
    <div className={styles.line} data-testid={testId} data-state={view.state}>
      <StatusBadge tone={view.badge.tone}>{view.badge.text}</StatusBadge>
      <p className="t-body">
        {view.text}
        {view.link ? (
          <>
            {" "}
            <Link to="/admin/projects" className="t-ui" data-testid={`${testId}-link`}>
              {BOARD_PAUSED_LINK}
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
