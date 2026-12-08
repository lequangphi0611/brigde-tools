import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

export type RelistenResult = { readonly kind: "issue_not_found" } | { readonly kind: "ok" };

/** Theo dõi lại (006b): `listening = NULL`. Không event, không job (không dịch bù, D3). Idempotent. */
export class RelistenIssue {
  constructor(private readonly deps: { readonly repository: TrackingRepository; readonly unitOfWork: UnitOfWork }) {}

  run(issueId: string): RelistenResult {
    const { repository, unitOfWork } = this.deps;
    return unitOfWork.run((): RelistenResult => {
      if (!repository.getIssue(issueId)) return { kind: "issue_not_found" };
      repository.setListening(issueId, null);
      return { kind: "ok" };
    });
  }
}
