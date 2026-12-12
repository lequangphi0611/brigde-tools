import { snapshotOf, type RuleSetSnapshot } from "../domain/rule-set.ts";
import type { RuleSetRepository } from "./rule-set-repository.port.ts";

export type RuleSetSnapshotRead = { readonly ok: true; readonly snapshot: RuleSetSnapshot } | { readonly ok: false; readonly error: "not_found" };

/**
 * API đọc công bố của Logging Rules (093 D-4, ADR-0045): bản chụp bộ rule của chính chủ. Chỉ đọc, không cache, không log. Context khác
 * (Worklog, từ 095) đọc qua port của mình, nối bằng adapter bọc lớp này ở composition root.
 */
export class ReadRuleSetSnapshot {
  constructor(private readonly deps: { readonly repository: RuleSetRepository }) {}

  /** Bản chụp phiên bản hiện hành (lớn nhất) của bộ rule của người này; chưa có → `null`. */
  current(ownerUserId: number): RuleSetSnapshot | null {
    const set = this.deps.repository.findByOwner(ownerUserId);
    if (set === null) return null;
    const version = this.deps.repository.currentVersion(set.id);
    return version === null ? null : snapshotOf(version);
  }

  /** Đúng phiên bản `version` của bộ `ruleSetId`; bộ không thuộc người này hoặc phiên bản không có → `not_found`. Phiên bản cũ vẫn đọc được. */
  of(ownerUserId: number, ruleSetId: number, version: number): RuleSetSnapshotRead {
    const set = this.deps.repository.findByOwner(ownerUserId);
    if (set === null || set.id !== ruleSetId) return { ok: false, error: "not_found" };
    const found = this.deps.repository.version(set.id, version);
    return found === null ? { ok: false, error: "not_found" } : { ok: true, snapshot: snapshotOf(found) };
  }
}
