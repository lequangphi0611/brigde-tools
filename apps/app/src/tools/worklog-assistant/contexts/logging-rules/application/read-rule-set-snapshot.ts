import { snapshotOf, type RuleSetSnapshot } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";

export type RuleSetSnapshotRead = { readonly ok: true; readonly snapshot: RuleSetSnapshot } | { readonly ok: false; readonly error: "not_found" };
/** (099) Như `RuleSetSnapshotRead`, nhưng bộ còn sống chưa có phiên bản nào → `ok: true, snapshot: null`. */
export type LatestRuleSetSnapshotRead = { readonly ok: true; readonly snapshot: RuleSetSnapshot | null } | { readonly ok: false; readonly error: "not_found" };

/**
 * API đọc công bố của Logging Rules (093 D-4, 094 D-4, ADR-0045): bản chụp bộ rule của chính chủ. Chỉ đọc, không cache, không log. Context
 * khác (Worklog, từ 095) đọc qua port của mình, nối bằng adapter bọc lớp này ở composition root; người đọc lưu `(ruleSetId, version)` của bản
 * chụp đã dùng.
 */
export class ReadRuleSetSnapshot {
  constructor(private readonly deps: { readonly repository: RuleSetRepository }) {}

  /** Bản chụp phiên bản hiện hành (lớn nhất) của bộ đang dùng của người này; chưa có bộ hoặc bộ đang dùng chưa có phiên bản → `null`. */
  current(ownerUserId: number): RuleSetSnapshot | null {
    const set = this.deps.repository.findActive(ownerUserId);
    if (set === null) return null;
    const version = this.deps.repository.currentVersion(set.id);
    return version === null ? null : snapshotOf(version);
  }

  /**
   * Đúng phiên bản `version` của bộ `ruleSetId` của người này, kể cả bộ đã xoá (tham chiếu cũ của nháp/ví dụ vẫn đọc được). Bộ không thuộc
   * người này hoặc phiên bản không có → `not_found`. Phiên bản cũ vẫn đọc được.
   */
  of(ownerUserId: number, ruleSetId: number, version: number): RuleSetSnapshotRead {
    const set = this.deps.repository.findById(ruleSetId);
    if (set === null || set.ownerUserId !== ownerUserId) return { ok: false, error: "not_found" };
    const found = this.deps.repository.version(set.id, version);
    return found === null ? { ok: false, error: "not_found" } : { ok: true, snapshot: snapshotOf(found) };
  }

  /**
   * (099 D-7) Phiên bản mới nhất (lớn nhất) của bộ `ruleSetId` của người này, dù bộ có đang dùng hay không. Bộ không thuộc người này, không
   * có, hoặc đã xoá mềm → `not_found`; bộ còn sống chưa có phiên bản nào → `snapshot: null`.
   */
  latest(ownerUserId: number, ruleSetId: number): LatestRuleSetSnapshotRead {
    const set = this.deps.repository.findById(ruleSetId);
    if (set === null || set.ownerUserId !== ownerUserId || set.deletedAt !== null) return { ok: false, error: "not_found" };
    const version = this.deps.repository.currentVersion(set.id);
    return { ok: true, snapshot: version === null ? null : snapshotOf(version) };
  }
}
