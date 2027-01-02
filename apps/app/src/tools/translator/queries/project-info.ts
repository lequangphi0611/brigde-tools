import type { BoardScanState } from "../contexts/tracking/domain/board-scan.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";

/** Việc quét của board cho người xem (018): khác `on` thì nội dung là của lúc `pausedAt`. Không có tên admin tạm dừng. */
export interface BoardScanInfo {
  readonly state: BoardScanState;
  readonly pausedAt: string | null;
}

export const boardScanInfo = ({ scan: { state, pausedAt } }: Pick<TrackedProject, "scan">): BoardScanInfo => ({ state, pausedAt });

/** Thông tin hiển thị của một project đang theo dõi, dùng chung cho read model Inbox, Backlog và viewing-project. */
export interface ProjectInfo {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  readonly scan: BoardScanInfo;
}

export const projectInfo = (p: TrackedProject): ProjectInfo => ({
  seq: p.seq, title: p.title, owner: p.owner, ownerType: p.ownerType, number: p.number, scan: boardScanInfo(p),
});
