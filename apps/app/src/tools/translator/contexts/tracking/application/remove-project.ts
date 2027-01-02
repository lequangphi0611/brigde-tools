import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { DomainEventPublisher } from "../../../../../shared/ports/domain-event-publisher.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { inScope } from "../../../../../shared/project-scope.ts";
import type { TrackedProject } from "../domain/issue.ts";
import { onlyOnPausedBoards } from "../domain/board-scan.ts";
import { projectRemovalDecision, removalPlan, type ProjectRemovalDenial, type ProjectRemover, type RemovalPlan } from "../domain/project-removal.ts";
import { NO_AUDIENCE, type ProjectAudience } from "./project-audience.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type RemoveProjectResult =
  | { readonly kind: "removed"; readonly seq: number; readonly purged: number; readonly kept: number }
  /** Không có board đang theo dõi với `seq` này, hoặc ngoài phạm vi người gỡ (không lộ lý do). */
  | { readonly kind: "project_not_found" }
  /** `seq` chỉ cho dòng log. */
  | { readonly kind: "denied"; readonly reason: ProjectRemovalDenial; readonly seq: number };

interface RemovalDeps {
  readonly repository: TrackingRepository;
  readonly audience: ProjectAudience;
}

/** Board đang theo dõi theo `seq`, trong phạm vi người gọi; không có → `undefined`. */
function findInScope(repository: TrackingRepository, seq: number, remover: ProjectRemover): TrackedProject | undefined {
  const project = repository.listProjects().find((p) => p.seq === seq);
  return project && inScope(remover.scope, project.id) ? project : undefined;
}

/** Tìm board, quyết định quyền gỡ (D-1) và lập kế hoạch dọn (D-2); dùng chung cho gỡ và xem trước. */
function prepareRemoval(
  deps: RemovalDeps,
  seq: number,
  remover: ProjectRemover,
):
  | { readonly kind: "project_not_found" }
  | { readonly kind: "denied"; readonly project: TrackedProject; readonly reason: ProjectRemovalDenial }
  | { readonly kind: "ok"; readonly project: TrackedProject; readonly plan: RemovalPlan; readonly memberCount: number } {
  const { repository, audience } = deps;
  const project = findInScope(repository, seq, remover);
  if (!project) return { kind: "project_not_found" };
  const viewers = audience.audienceOf([project.id]).get(project.id) ?? NO_AUDIENCE;
  const decision = projectRemovalDecision(project, remover, viewers);
  if (!decision.ok) return { kind: "denied", project, reason: decision.reason };
  const issueIds = repository.listIssues(project.id).map((i) => i.id);
  const plan = removalPlan(project.id, repository.listBoardsOf(issueIds));
  return { kind: "ok", project, plan, memberCount: viewers.memberIds.length };
}

/**
 * Gỡ board (120a, D-3, ADR-0056 QĐ 1), một `UnitOfWork`: tìm board đang theo dõi theo `seq` (không có hoặc ngoài phạm vi →
 * `project_not_found`); quyết định quyền gỡ (`denied` → không ghi gì); xoá hẳn issue chỉ thuộc board (`purgeIssues`); issue giữ mất
 * hàng `project_issue` của board và đóng hiệu lực tính lại; xoá lựa chọn project đang xem trỏ tới board; (119) xoá lịch sử tự cấp của board; đánh dấu gỡ
 * (`removed_at`, `baselined_at = NULL`, mốc poll NULL); phát `ProjectRemoved` (handler Translation, Notification, Identity cùng transaction; ném →
 * rollback cả việc gỡ). Hai lời gọi liên tiếp: lần sau `project_not_found`.
 */
export class RemoveProject {
  constructor(
    private readonly deps: RemovalDeps & {
      readonly unitOfWork: UnitOfWork;
      readonly publisher: DomainEventPublisher;
      readonly clock: Clock;
    },
  ) {}

  run(seq: number, remover: ProjectRemover): RemoveProjectResult {
    const { repository, unitOfWork, publisher, clock } = this.deps;
    return unitOfWork.run((): RemoveProjectResult => {
      const prepared = prepareRemoval(this.deps, seq, remover);
      if (prepared.kind === "project_not_found") return prepared;
      if (prepared.kind === "denied") return { kind: "denied", reason: prepared.reason, seq: prepared.project.seq };
      const { project, plan } = prepared;
      const at = clock.now().toISOString();
      repository.purgeIssues(plan.purge);
      const current = repository.getIssues(plan.keep.map((k) => k.issueId));
      for (const kept of plan.keep) {
        repository.deleteProjectIssue(project.id, kept.issueId);
        if (current.get(kept.issueId)?.closed !== kept.closed) repository.setIssueClosed(kept.issueId, kept.closed, at);
      }
      repository.deleteViewingProjectsOf(project.id);
      repository.deleteSelfGrantsOf(project.id); // 119 D-5: thêm lại board là sạch lịch sử tự cấp
      repository.markProjectRemoved(project.id, at);
      publisher.publish([{ type: "ProjectRemoved", projectId: project.id, removedBy: remover.userId, purgedIssueIds: [...plan.purge], occurredAt: at }]);
      if (project.scan.state !== "on") {
        // 018: issue giữ lại không còn board tạm dừng nào thì không còn lý do giữ job của nó.
        const kept = plan.keep.map((k) => k.issueId);
        const stillPaused = onlyOnPausedBoards(repository.listBoardsOf(kept));
        const released = kept.filter((id) => !stillPaused.has(id));
        if (released.length > 0) publisher.publish([{ type: "PausedIssuesReleased", projectId: project.id, issueIds: released, occurredAt: at }]);
      }
      return { kind: "removed", seq: project.seq, purged: plan.purge.length, kept: plan.keep.length };
    });
  }
}

export type PreviewProjectRemovalResult =
  | {
      readonly kind: "ok";
      readonly seq: number;
      readonly title: string | null;
      /** Số issue sẽ xoá hẳn. */
      readonly purge: number;
      /** Số issue giữ (còn trên board đang theo dõi khác). */
      readonly keep: number;
      /** Số member mất quyền xem board (HTTP chỉ trả cho admin). */
      readonly memberCount: number;
    }
  | { readonly kind: "project_not_found" }
  | { readonly kind: "denied"; readonly seq: number; readonly title: string | null; readonly reason: ProjectRemovalDenial };

/** Xem trước gỡ board (120a, D-3): cùng quyết định và kế hoạch như `RemoveProject`, chỉ đọc, ngoài transaction. */
export class PreviewProjectRemoval {
  constructor(private readonly deps: RemovalDeps) {}

  run(seq: number, viewer: ProjectRemover): PreviewProjectRemovalResult {
    const prepared = prepareRemoval(this.deps, seq, viewer);
    if (prepared.kind === "project_not_found") return prepared;
    const { project } = prepared;
    if (prepared.kind === "denied") return { kind: "denied", seq: project.seq, title: project.title, reason: prepared.reason };
    return { kind: "ok", seq: project.seq, title: project.title, purge: prepared.plan.purge.length, keep: prepared.plan.keep.length, memberCount: prepared.memberCount };
  }
}
