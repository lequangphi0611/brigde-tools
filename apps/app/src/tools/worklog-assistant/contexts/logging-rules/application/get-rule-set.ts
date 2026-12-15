import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { RuleSetDetail, RuleSetSnapshot } from "../domain/rule-set.ts";
import { ReadRuleSetSnapshot } from "./read-rule-set-snapshot.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";
import { liveSetOf, summaryOf } from "./rule-set-views.ts";

export type RuleSetDetailRead = { readonly ok: true; readonly ruleSet: RuleSetDetail } | { readonly ok: false; readonly error: "not_found" };

/** Đọc bộ rule của người dùng hiện tại cho trang rule (093 D-4, 094 D-4). Chỉ đọc, không log. */
export class GetRuleSet {
  private readonly snapshots: ReadRuleSetSnapshot;

  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork }) {
    this.snapshots = new ReadRuleSetSnapshot({ repository: deps.repository });
  }

  /** Bản chụp phiên bản hiện hành của bộ đang dùng (094: đổi nghĩa từ "bộ duy nhất"); chưa có bộ hoặc bộ chưa có phiên bản → `null`. */
  forUser(userId: number): RuleSetSnapshot | null {
    return this.deps.unitOfWork.run(() => this.snapshots.current(userId));
  }

  /**
   * Bộ còn sống `ruleSetId` của chính người này + nội dung phiên bản hiện hành (chưa có phiên bản → `rows: []`, `instruction: ""`,
   * `version: null`). Không có, của người khác, đã xoá → `not_found`.
   */
  byId(userId: number, ruleSetId: number): RuleSetDetailRead {
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): RuleSetDetailRead => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      const current = repository.currentVersion(set.id);
      const summary = summaryOf(repository, set);
      return { ok: true, ruleSet: { ...summary, rows: current?.content.rows ?? [], instruction: current?.content.instruction ?? "" } };
    });
  }
}
