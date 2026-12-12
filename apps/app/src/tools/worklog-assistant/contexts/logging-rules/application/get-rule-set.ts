import type { RuleSetSnapshot } from "../domain/rule-set.ts";
import { ReadRuleSetSnapshot } from "./read-rule-set-snapshot.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";

/** Đọc bộ rule của người dùng hiện tại cho trang rule (093 D-4): bộ + phiên bản hiện hành, hoặc `null`. */
export class GetRuleSet {
  private readonly snapshots: ReadRuleSetSnapshot;

  constructor(deps: { readonly repository: RuleSetRepository }) {
    this.snapshots = new ReadRuleSetSnapshot(deps);
  }

  forUser(userId: number): RuleSetSnapshot | null {
    return this.snapshots.current(userId);
  }
}
