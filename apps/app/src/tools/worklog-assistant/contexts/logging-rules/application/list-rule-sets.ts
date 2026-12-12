import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import type { RuleSetSummary } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";
import { summariesOf } from "./rule-set-views.ts";

/** Danh sách bộ rule còn sống của người dùng hiện tại (094 D-4): theo `createdAt` rồi `id`, mỗi bộ kèm phiên bản hiện hành. Chỉ đọc, không log. */
export class ListRuleSets {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork }) {}

  forUser(userId: number): RuleSetSummary[] {
    return this.deps.unitOfWork.run(() => summariesOf(this.deps.repository, userId));
  }
}
