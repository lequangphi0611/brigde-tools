import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { MAX_RULE_SETS, parseRuleSetName, ruleSetNameTaken, type RuleSetNameError } from "../domain/rule-set-name.ts";
import { copiedContentOf, sharedRuleSetOf, sharedRuleSetSummaryOf, type RuleSetShare, type SharedRuleSet, type SharedRuleSetSummary } from "../domain/rule-set-share.ts";
import type { RuleSetContent, RuleSetSummary } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";
import { summaryOf } from "./rule-set-views.ts";
import type { ShareOwnerDirectory } from "./share-owner-directory.port.ts";

// Bộ rule người khác share (100 D-5): danh sách, chi tiết, copy thành bộ mới của người xem. Người xem không bao giờ thấy bộ của chính mình,
// bộ đã xoá, bộ của người share không đủ điều kiện (khoá, mất quyền tool: tính lúc đọc); ba ca gộp `not_found`. Không log, không event.

type NotFound = { readonly ok: false; readonly error: "not_found" };

interface ReadableShare {
  readonly share: RuleSetShare;
  readonly ownerName: string;
  readonly content: RuleSetContent;
}

/** Bản share mà `viewerId` đọc được, hoặc `null`. Gọi trong `UnitOfWork.run`. */
function readableShare(repository: RuleSetRepository, owners: ShareOwnerDirectory, viewerId: number, ruleSetId: number): ReadableShare | null {
  const set = repository.findById(ruleSetId);
  if (set === null || set.deletedAt !== null || set.ownerUserId === viewerId) return null;
  const share = repository.findShare(set.id);
  if (share === null) return null;
  const ownerName = owners.eligibleOwners([set.ownerUserId]).get(set.ownerUserId);
  if (ownerName === undefined) return null;
  const version = repository.version(set.id, share.version);
  return version === null ? null : { share, ownerName, content: version.content };
}

/** Danh sách bộ được share cho người xem (100 D-5): theo giờ share mới nhất trước. Chỉ đọc. */
export class ListSharedRuleSets {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly owners: ShareOwnerDirectory; readonly unitOfWork: UnitOfWork }) {}

  forUser(userId: number): SharedRuleSetSummary[] {
    const { repository, owners } = this.deps;
    return this.deps.unitOfWork.run(() => {
      const shares = repository.listShares().filter((s) => s.ownerUserId !== userId);
      if (shares.length === 0) return [];
      const names = owners.eligibleOwners([...new Set(shares.map((s) => s.ownerUserId))]);
      return shares.flatMap((s) => {
        const ownerName = names.get(s.ownerUserId);
        const version = ownerName === undefined ? null : repository.version(s.ruleSetId, s.version);
        if (ownerName === undefined || version === null) return [];
        const share: RuleSetShare = { ruleSetId: s.ruleSetId, version: s.version, name: s.name, sharedAt: s.sharedAt };
        return [sharedRuleSetSummaryOf(share, ownerName, version.content)];
      });
    });
  }
}

export type GetSharedRuleSetResult = { readonly ok: true; readonly sharedRuleSet: SharedRuleSet } | NotFound;

/** Chi tiết một bộ được share: đúng phiên bản ghim (100 D-5). Không share / bộ của chính mình / chủ không đủ điều kiện / đã xoá → `not_found`. */
export class GetSharedRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly owners: ShareOwnerDirectory; readonly unitOfWork: UnitOfWork }) {}

  of(userId: number, ruleSetId: number): GetSharedRuleSetResult {
    return this.deps.unitOfWork.run((): GetSharedRuleSetResult => {
      const r = readableShare(this.deps.repository, this.deps.owners, userId, ruleSetId);
      return r === null ? { ok: false, error: "not_found" } : { ok: true, sharedRuleSet: sharedRuleSetOf(r.share, r.ownerName, r.content) };
    });
  }
}

export type CopySharedRuleSetResult =
  | { readonly ok: true; readonly ruleSet: RuleSetSummary }
  | { readonly ok: false; readonly error: "invalid_name"; readonly code: RuleSetNameError }
  | NotFound
  | { readonly ok: false; readonly error: "share_changed"; readonly current: RuleSetShare }
  | { readonly ok: false; readonly error: "too_many_rule_sets"; readonly max: number }
  | { readonly ok: false; readonly error: "duplicate_name" }
  | { readonly ok: false; readonly error: "shared_content_invalid" };

/**
 * Copy bản share thành bộ mới độc lập của người copy (100 D-5), trong một transaction. Thứ tự kiểm (lỗi đầu tiên thắng): tên → bản share đọc
 * được → `version` là phiên bản đang share → chưa đủ `MAX_RULE_SETS` bộ còn sống → tên không trùng → nội dung qua luật hiện hành. Bộ mới:
 * chủ = người copy, đang dùng chỉ khi người copy chưa có bộ còn sống nào, phiên bản 1 = nội dung ghim. Không lưu gì liên kết tới bộ gốc.
 */
export class CopySharedRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly owners: ShareOwnerDirectory; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  copy(userId: number, ruleSetId: number, command: { readonly version: number; readonly name: string }): CopySharedRuleSetResult {
    const parsed = parseRuleSetName(command.name);
    if (!parsed.ok) return { ok: false, error: "invalid_name", code: parsed.code };
    const at = this.deps.clock.now().toISOString();
    const { repository, owners } = this.deps;
    return this.deps.unitOfWork.run((): CopySharedRuleSetResult => {
      const r = readableShare(repository, owners, userId, ruleSetId);
      if (r === null) return { ok: false, error: "not_found" };
      if (r.share.version !== command.version) return { ok: false, error: "share_changed", current: r.share };
      const live = repository.listLiveByOwner(userId);
      if (live.length >= MAX_RULE_SETS) return { ok: false, error: "too_many_rule_sets", max: MAX_RULE_SETS };
      if (ruleSetNameTaken(parsed.name, live)) return { ok: false, error: "duplicate_name" };
      const content = copiedContentOf(r.content);
      if (content === null) return { ok: false, error: "shared_content_invalid" };
      const set = repository.create(userId, parsed.name, live.length === 0, at);
      repository.appendVersion(set.id, 1, content, at);
      return { ok: true, ruleSet: summaryOf(repository, set) };
    });
  }
}
