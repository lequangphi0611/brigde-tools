import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { MAX_RULE_SETS, parseRuleSetName, ruleSetNameTaken, type RuleSetNameError } from "../domain/rule-set-name.ts";
import type { RuleSetSummary } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";
import { liveSetOf, summariesOf, summaryOf } from "./rule-set-views.ts";

// Thao tác trên bộ rule của người dùng hiện tại (094 D-4). Mỗi thao tác một `UnitOfWork.run`; đổi tên, đặt bộ đang dùng, xoá không tạo phiên
// bản. Bộ không có, của người khác hay đã xoá đều là `not_found` (không lộ bộ của người khác). Không log (tên bộ có thể là dữ liệu công ty),
// không event.

type NameInvalid = { readonly ok: false; readonly error: "invalid_name"; readonly code: RuleSetNameError };
type NotFound = { readonly ok: false; readonly error: "not_found" };

export type CreateRuleSetResult =
  | { readonly ok: true; readonly ruleSet: RuleSetSummary }
  | NameInvalid
  | { readonly ok: false; readonly error: "too_many_rule_sets"; readonly max: number }
  | { readonly ok: false; readonly error: "duplicate_name" };

/**
 * Tạo bộ mới, chưa có phiên bản (094 D-4): tên hợp lệ → chưa đủ `MAX_RULE_SETS` bộ còn sống → tên không trùng bộ còn sống nào. Bộ mới là bộ
 * đang dùng chỉ khi người này chưa có bộ còn sống nào; không đổi bộ đang dùng khi đã có.
 */
export class CreateRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  create(userId: number, command: { readonly name: string }): CreateRuleSetResult {
    const parsed = parseRuleSetName(command.name);
    if (!parsed.ok) return { ok: false, error: "invalid_name", code: parsed.code };
    const at = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): CreateRuleSetResult => {
      const live = repository.listLiveByOwner(userId);
      if (live.length >= MAX_RULE_SETS) return { ok: false, error: "too_many_rule_sets", max: MAX_RULE_SETS };
      if (ruleSetNameTaken(parsed.name, live)) return { ok: false, error: "duplicate_name" };
      const set = repository.create(userId, parsed.name, live.length === 0, at);
      return { ok: true, ruleSet: summaryOf(repository, set) };
    });
  }
}

export type RenameRuleSetResult = { readonly ok: true; readonly ruleSet: RuleSetSummary } | NameInvalid | NotFound | { readonly ok: false; readonly error: "duplicate_name" };

/** Đổi tên bộ còn sống của chính người này (094 D-4): tên giống hệt hiện tại (sau chuẩn hoá) → thành công, không ghi; trùng bộ khác → `duplicate_name`. */
export class RenameRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork }) {}

  rename(userId: number, ruleSetId: number, command: { readonly name: string }): RenameRuleSetResult {
    const parsed = parseRuleSetName(command.name);
    if (!parsed.ok) return { ok: false, error: "invalid_name", code: parsed.code };
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): RenameRuleSetResult => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      if (set.name === parsed.name) return { ok: true, ruleSet: summaryOf(repository, set) };
      const others = repository.listLiveByOwner(userId).filter((s) => s.id !== set.id);
      if (ruleSetNameTaken(parsed.name, others)) return { ok: false, error: "duplicate_name" };
      repository.rename(set.id, parsed.name);
      return { ok: true, ruleSet: summaryOf(repository, { ...set, name: parsed.name }) };
    });
  }
}

export type ActivateRuleSetResult = { readonly ok: true; readonly ruleSets: RuleSetSummary[] } | NotFound;

/** Đặt bộ còn sống của chính người này thành bộ đang dùng (094 D-4); bộ cũ bỏ `active`. Đã là bộ đang dùng → thành công, không ghi. Trả danh sách sau khi đổi. */
export class ActivateRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork }) {}

  activate(userId: number, ruleSetId: number): ActivateRuleSetResult {
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): ActivateRuleSetResult => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      if (!set.active) repository.setActive(userId, set.id);
      return { ok: true, ruleSets: summariesOf(repository, userId) };
    });
  }
}

export type DeleteRuleSetResult = { readonly ok: true } | NotFound | { readonly ok: false; readonly error: "rule_set_active" };

/**
 * Xoá mềm bộ còn sống của chính người này (094 D-4): bộ đang dùng khi còn bộ khác → `rule_set_active` (đổi bộ đang dùng trước); còn lại
 * `deletedAt = at`, bỏ `active`, xoá bản share của bộ (100). Không xoá, không sửa phiên bản nào. Xoá bộ duy nhất → người này về 0 bộ.
 */
export class DeleteRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  delete(userId: number, ruleSetId: number): DeleteRuleSetResult {
    const at = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): DeleteRuleSetResult => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      if (set.active && repository.listLiveByOwner(userId).length > 1) return { ok: false, error: "rule_set_active" };
      repository.markDeleted(set.id, at);
      // 100 D-2: bản share mất cùng lúc (cùng transaction); bản người khác đã copy không liên quan (không liên kết gốc).
      repository.deleteShare(set.id);
      return { ok: true };
    });
  }
}
