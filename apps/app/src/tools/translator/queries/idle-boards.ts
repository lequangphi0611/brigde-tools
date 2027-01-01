import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { vnDateOf, type VnDate } from "../../../shared/vn-date.ts";
import type { BoardOpenLog } from "../contexts/tracking/application/board-open-log.port.ts";
import type { ProjectAudience } from "../contexts/tracking/application/project-audience.port.ts";
import type { TrackingRepository } from "../contexts/tracking/application/tracking-repository.port.ts";
import { BOARD_IDLE_DAYS, boardIdleness } from "../contexts/tracking/domain/board-idle.ts";
import type { TrackedProject } from "../contexts/tracking/domain/issue.ts";
import { boardScanInfo, type BoardScanInfo } from "./project-info.ts";
import { removalPlan } from "../contexts/tracking/domain/project-removal.ts";
import type { TranslationJobRepository } from "../contexts/translation/application/translation-job-repository.port.ts";

export interface IdleBoard {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
  /** `false`: board khai trong `config.json`, không gỡ được từ app (120a). */
  readonly removable: boolean;
  readonly lastOpenedOn: VnDate | null;
  readonly idleDays: number;
}

/** Board đang tốn gì. Chỉ tính issue không nằm trên board nào khác đang theo dõi: gỡ hay dừng quét board này chỉ bớt được phần đó. */
export interface IdleBoardCost {
  readonly issues: number;
  /** Cỡ chữ của nội dung và bản dịch. */
  readonly bytes: number;
  /** Số mục AI dịch trong `BOARD_IDLE_DAYS` ngày qua. */
  readonly translations: number;
  /** Tên member có quyền xem, kể cả tài khoản đang khoá. */
  readonly members: readonly string[];
}

export interface IdleBoardList<B> {
  /** App biết việc mở board từ ngày này; `null` khi chưa ai mở board nào. */
  readonly countedSince: VnDate | null;
  readonly idleAfterDays: number;
  /** Lâu không mở nhất trước. */
  readonly idle: readonly B[];
}

export interface IdleBoardWaiting {
  readonly seq: number;
  readonly title: string | null;
  readonly idleDays: number;
  /** Số job đang chờ dịch của board. */
  readonly waiting: number;
}

/** Board admin đang tạm dừng quét, hoặc đã bấm quét lại mà chưa quét bù xong (018). */
export interface PausedBoard {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
  readonly removable: boolean;
  readonly scan: BoardScanInfo & { readonly pausedBy: string | null };
}

interface Found {
  readonly project: TrackedProject;
  readonly board: IdleBoard;
}

const byName = (a: string, b: string): number => {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x < y ? -1 : x > y ? 1 : 0;
};

/**
 * Read model (ADR-0013, 228): board app vẫn quét mà lâu không ai mở, và board đó đang tốn gì. Nơi duy nhất quyết định board nào bị nêu: trang Dữ liệu, Cần xử
 * lý và Tốc độ cùng đọc ở đây. Chỉ đọc, mỗi phương thức một `UnitOfWork`.
 */
export class IdleBoardsQuery {
  constructor(
    private readonly deps: {
      readonly tracking: TrackingRepository;
      readonly opens: BoardOpenLog;
      readonly jobs: TranslationJobRepository;
      readonly audience: ProjectAudience;
      readonly unitOfWork: UnitOfWork;
      readonly clock: Clock;
    },
  ) {}

  list(): IdleBoardList<IdleBoard> {
    return this.deps.unitOfWork.run(() => {
      const { countedSince, found } = this.find();
      return { countedSince, idleAfterDays: BOARD_IDLE_DAYS, idle: found.map((f) => f.board) };
    });
  }

  withCosts(): IdleBoardList<IdleBoard & IdleBoardCost> & { readonly paused: readonly (PausedBoard & IdleBoardCost)[] } {
    const { tracking, audience, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const { countedSince, found } = this.find();
      const stopped = tracking.listProjects().filter((p) => p.scan.state !== "on");
      const viewers = audience.audienceOf([...found.map((f) => f.project), ...stopped].map((p) => p.id));
      const names = audience.usernamesOf([...new Set([...[...viewers.values()].flatMap((v) => v.memberIds), ...stopped.flatMap((p) => p.scan.pausedBy ?? [])])]);
      const costOf = ({ id }: TrackedProject): IdleBoardCost => ({ ...this.costOf(id), members: (viewers.get(id)?.memberIds ?? []).flatMap((m) => names.get(m) ?? []).sort(byName) });
      const idle = found.map(({ project, board }) => ({ ...board, ...costOf(project) }));
      const paused = stopped
        .map((p) => {
          const { seq, title, owner, number, source, scan } = p;
          return { seq, title, owner, number, removable: source !== "config", scan: { ...boardScanInfo(p), pausedBy: scan.pausedBy === null ? null : (names.get(scan.pausedBy) ?? null) }, ...costOf(p) };
        })
        .sort((a, b) => Date.parse(a.scan.pausedAt ?? "") - Date.parse(b.scan.pausedAt ?? "") || a.seq - b.seq);
      return { countedSince, idleAfterDays: BOARD_IDLE_DAYS, idle, paused };
    });
  }

  /** Job đang chờ dịch của issue mà **mọi** board đang quét nó đều không ai mở; mỗi job tính cho một board (`seq` nhỏ nhất). */
  waiting(): IdleBoardWaiting[] {
    const { tracking, jobs, unitOfWork, clock } = this.deps;
    return unitOfWork.run(() => {
      const { found } = this.find();
      if (found.length === 0) return [];
      const idle = new Map(found.map((f) => [f.project.id, f]));
      const boardsOf = new Map<string, string[]>();
      for (const b of tracking.listBoardsOf(jobs.readyIssueIds(clock.now().toISOString()))) {
        if (b.projectScanned && b.onBoard) boardsOf.set(b.issueId, [...(boardsOf.get(b.issueId) ?? []), b.projectId]);
      }
      const counts = new Map<string, number>();
      for (const [first, ...rest] of boardsOf.values()) {
        if (first !== undefined && [first, ...rest].every((id) => idle.has(id))) counts.set(first, (counts.get(first) ?? 0) + 1);
      }
      return found.flatMap(({ project, board: { seq, title, idleDays } }) => {
        const waiting = counts.get(project.id);
        return waiting === undefined ? [] : [{ seq, title, idleDays, waiting }];
      });
    });
  }

  private find(): { countedSince: VnDate | null; found: Found[] } {
    const { tracking, opens, clock } = this.deps;
    const today = vnDateOf(clock.now());
    const countedSince = opens.firstDay();
    const last = opens.lastOpens();
    const found = tracking.listProjects().flatMap((project): Found[] => {
      if (project.scan.state !== "on") return []; // 018: nằm ở danh sách tạm dừng
      const dayOf = (at: string | null): VnDate | null => (at === null ? null : vnDateOf(new Date(at)));
      const idleness = boardIdleness({ lastOpenedOn: last.get(project.id) ?? null, baselinedOn: dayOf(project.baselinedAt), resumedOn: dayOf(project.scan.resumedAt), countedSince }, today);
      if (idleness === null || idleness.idleDays < BOARD_IDLE_DAYS) return [];
      const { seq, title, owner, number, source } = project;
      return [{ project, board: { seq, title, owner, number, removable: source !== "config", ...idleness } }];
    });
    return { countedSince, found: found.sort((a, b) => b.board.idleDays - a.board.idleDays || a.board.seq - b.board.seq) };
  }

  private costOf(projectId: string): Omit<IdleBoardCost, "members"> {
    const { tracking, jobs, clock } = this.deps;
    const since = new Date(clock.now().getTime() - BOARD_IDLE_DAYS * 86_400_000).toISOString();
    const { purge } = removalPlan(projectId, tracking.listBoardsOf(tracking.listIssues(projectId).map((i) => i.id)));
    const translated = jobs.translationFootprint(purge, since);
    return { issues: purge.length, bytes: tracking.contentBytesOf(purge) + translated.bytes, translations: translated.recent };
  }
}
