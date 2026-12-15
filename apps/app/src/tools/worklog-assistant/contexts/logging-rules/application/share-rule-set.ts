import type { Clock } from "../../../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { shareDecision, sharedRuleSetOf, shareOutdated, type RuleSetShare, type SharedRuleSet } from "../domain/rule-set-share.ts";
import type { RuleSetVersionStamp } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";
import { liveSetOf } from "./rule-set-views.ts";
import type { ShareOwnerDirectory } from "./share-owner-directory.port.ts";

// Share bộ rule của chính người dùng hiện tại (100 D-5). Mỗi thao tác một `UnitOfWork.run`. Bộ không có, của người khác hay đã xoá đều
// `not_found` (không lộ bộ của người khác). Không log (tên bộ, nội dung là dữ liệu công ty), không event.

type NotFound = { readonly ok: false; readonly error: "not_found" };

export interface RuleSetShareView {
  readonly share: RuleSetShare | null;
  /** Bộ đã có phiên bản mới hơn hoặc tên khác bản share (khối Share của chủ). */
  readonly outdated: boolean;
  /** Đúng giá trị người khác sẽ thấy (`GetSharedRuleSet`) nếu chủ share ngay bây giờ; bộ chưa có phiên bản → `null`. */
  readonly preview: SharedRuleSet | null;
}

export type GetRuleSetShareResult = { readonly ok: true; readonly view: RuleSetShareView } | NotFound;

/** Trạng thái share + bản xem trước của một bộ còn sống của chính người này (100 D-5). Chỉ đọc. */
export class GetRuleSetShare {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly owners: ShareOwnerDirectory; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  of(userId: number, ruleSetId: number): GetRuleSetShareResult {
    const at = this.deps.clock.now().toISOString();
    const { repository, owners } = this.deps;
    return this.deps.unitOfWork.run((): GetRuleSetShareResult => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      const share = repository.findShare(set.id);
      const current = repository.currentVersion(set.id);
      const stamp = current === null ? null : { version: current.version, savedAt: current.savedAt };
      const outdated = share !== null && shareOutdated(share, stamp, set.name);
      if (current === null) return { ok: true, view: { share, outdated, preview: null } };
      const ownerName = owners.eligibleOwners([userId]).get(userId);
      // Người gọi đã qua cổng quyền của tool nên luôn đủ điều kiện; vắng là lỗi lập trình (không dựng bản xem trước không tên chủ).
      if (ownerName === undefined) throw new Error("share owner not eligible");
      // Như `ShareRuleSet` sẽ quyết: đã share đúng phiên bản + tên → giữ giờ share cũ; còn lại → giờ share = bây giờ.
      const decision = shareDecision(stamp, current.version, set.name, share);
      const pinned: RuleSetShare = decision.kind === "unchanged" ? decision.share : { ruleSetId: set.id, version: current.version, name: set.name, sharedAt: at };
      return { ok: true, view: { share, outdated, preview: sharedRuleSetOf(pinned, ownerName, current.content) } };
    });
  }
}

export type ShareRuleSetResult =
  | { readonly ok: true; readonly changed: boolean; readonly share: RuleSetShare }
  | NotFound
  | { readonly ok: false; readonly error: "version_conflict"; readonly current: RuleSetVersionStamp | null };

/**
 * Share (hoặc cập nhật bản share) đúng phiên bản `version` mà chủ đã xem trước (100 D-4, D-5): khác phiên bản hiện hành (hay bộ chưa có
 * phiên bản) → `version_conflict`, không share; đã share đúng phiên bản và tên → `changed: false`, giờ share giữ nguyên.
 */
export class ShareRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork; readonly clock: Clock }) {}

  share(userId: number, ruleSetId: number, command: { readonly version: number }): ShareRuleSetResult {
    const at = this.deps.clock.now().toISOString();
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): ShareRuleSetResult => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      const decision = shareDecision(repository.currentStamp(set.id), command.version, set.name, repository.findShare(set.id));
      if (decision.kind === "conflict") return { ok: false, error: "version_conflict", current: decision.current };
      if (decision.kind === "unchanged") return { ok: true, changed: false, share: decision.share };
      const share: RuleSetShare = { ruleSetId: set.id, version: decision.version, name: decision.name, sharedAt: at };
      repository.upsertShare(share);
      return { ok: true, changed: true, share };
    });
  }
}

export type UnshareRuleSetResult = { readonly ok: true } | NotFound;

/** Tắt share bộ còn sống của chính người này (100 D-5): idempotent (chưa share cũng `ok`). Không thu hồi bản người khác đã copy. */
export class UnshareRuleSet {
  constructor(private readonly deps: { readonly repository: RuleSetRepository; readonly unitOfWork: UnitOfWork }) {}

  unshare(userId: number, ruleSetId: number): UnshareRuleSetResult {
    const { repository } = this.deps;
    return this.deps.unitOfWork.run((): UnshareRuleSetResult => {
      const set = liveSetOf(repository, userId, ruleSetId);
      if (set === null) return { ok: false, error: "not_found" };
      repository.deleteShare(set.id);
      return { ok: true };
    });
  }
}
