import type { UnitOfWork } from "../../../../../shared/ports/unit-of-work.port.ts";
import { MAX_EDIT_EXAMPLES, PROMPT_EXAMPLES, changedFieldsOf, ruleMappingsCompatible, type EditExample, type EditExampleField } from "../domain/edit-example.ts";
import { vnDateOf, vnTimeOf, type VnDate } from "../domain/vn-date.ts";
import type { DraftEntryValue, DraftRuleRow } from "../domain/worklog-draft.ts";
import type { EditExampleRepository } from "./edit-example-repository.port.ts";
import type { RuleSetVersionReader } from "./rule-set-version-reader.port.ts";

/** Một ví dụ gửi trình duyệt (099 D-7). Không `aiOrigin`, model, id bản ghi đã log, worklog id Jira. */
export interface EditExampleDto {
  readonly id: number;
  /** ISO UTC. */
  readonly createdAt: string;
  /** `"HH:mm DD/MM/YYYY"` giờ VN. */
  readonly createdTime: string;
  /** Ngày của worklog đã log. */
  readonly date: VnDate;
  readonly message: string;
  readonly aiDraft: DraftEntryValue;
  readonly logged: DraftEntryValue;
  readonly changed: readonly EditExampleField[];
  /** Ánh xạ của phiên bản ví dụ tương thích với phiên bản mới nhất của bộ. */
  readonly usable: boolean;
}

export interface EditExamplesDto {
  readonly max: number;
  readonly perPrompt: number;
  readonly examples: readonly EditExampleDto[];
}

export type ListEditExamplesResult = { readonly ok: true; readonly view: EditExamplesDto } | { readonly ok: false; readonly error: "not_found" };

/** `"HH:mm DD/MM/YYYY"` giờ VN của một thời điểm ISO. */
export function vnDateTimeTextOf(iso: string): string {
  const at = new Date(iso);
  const [y, m, d] = vnDateOf(at).split("-");
  return `${vnTimeOf(at)} ${d}/${m}/${y}`;
}

const fieldsOf = (v: DraftEntryValue): DraftEntryValue => ({ logTicket: v.logTicket, workRef: v.workRef, durationMinutes: v.durationMinutes, description: v.description });

function dtoOf(e: EditExample, usable: boolean): EditExampleDto {
  return {
    id: e.id,
    createdAt: e.createdAt,
    createdTime: vnDateTimeTextOf(e.createdAt),
    date: e.logged.date,
    message: e.userText,
    aiDraft: fieldsOf(e.aiEntry),
    logged: fieldsOf(e.logged),
    changed: changedFieldsOf(e),
    usable,
  };
}

/**
 * Ví dụ sửa của một bộ rule của chính người gọi (099 D-7, `GET /edit-examples?ruleSetId=`): mới → cũ; `usable` so ánh xạ của phiên bản
 * ví dụ với **phiên bản mới nhất** của bộ (mỗi phiên bản đọc một lần; đọc phiên bản lỗi → `usable: false`). Ví dụ không đọc được (JSON
 * hỏng) bị bỏ khỏi danh sách để các ví dụ còn lại vẫn xem và xoá được. Bộ không có, của người khác hoặc đã xoá → `not_found`. Chỉ đọc, không log.
 */
export class ListEditExamples {
  constructor(private readonly deps: { readonly examples: Pick<EditExampleRepository, "listReadableForRuleSet">; readonly ruleVersions: RuleSetVersionReader; readonly unitOfWork: UnitOfWork }) {}

  forRuleSet(userId: number, ruleSetId: number): ListEditExamplesResult {
    const read = this.deps.ruleVersions.latest(userId, ruleSetId);
    if (!read.found) return { ok: false, error: "not_found" };
    const latest = read.ruleSet;
    const saved = this.deps.unitOfWork.run(() => this.deps.examples.listReadableForRuleSet(userId, ruleSetId));
    const rowsByVersion = new Map<number, readonly DraftRuleRow[] | null>(latest === null ? [] : [[latest.version, latest.rows]]);
    const usable = (version: number): boolean => {
      if (latest === null) return false;
      if (!rowsByVersion.has(version)) {
        let rows: readonly DraftRuleRow[] | null;
        try {
          rows = this.deps.ruleVersions.of(userId, ruleSetId, version)?.rows ?? null;
        } catch {
          rows = null;
        }
        rowsByVersion.set(version, rows);
      }
      const rows = rowsByVersion.get(version) ?? null;
      return rows !== null && ruleMappingsCompatible(rows, latest.rows);
    };
    return { ok: true, view: { max: MAX_EDIT_EXAMPLES, perPrompt: PROMPT_EXAMPLES, examples: saved.map((e) => dtoOf(e, usable(e.ruleVersion))) } };
  }
}

/** Xoá một ví dụ sửa của chính người gọi (099 D-7, `DELETE /edit-examples/:id`). Không có hoặc của người khác → `not_found` (không phân biệt). */
export class DeleteEditExample {
  constructor(private readonly deps: { readonly examples: Pick<EditExampleRepository, "delete">; readonly unitOfWork: UnitOfWork }) {}

  delete(userId: number, id: number): { readonly ok: true } | { readonly ok: false; readonly error: "not_found" } {
    return this.deps.unitOfWork.run(() => this.deps.examples.delete(userId, id)) ? { ok: true } : { ok: false, error: "not_found" };
  }
}
