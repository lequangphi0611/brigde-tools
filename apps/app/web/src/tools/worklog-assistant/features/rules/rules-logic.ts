import type { ProjectKind, ProjectMappingDto, RuleSetDetailDto, RuleSetDto, RuleSetIssue, SaveRulesBody, SaveRulesOutcome, VersionStamp } from "./api.ts";
import { MAX_INSTRUCTION_LENGTH, normalizeInstruction } from "./instruction.ts";
import { codeCopy, copy, requiredCopy, tooLongCopy, tooManyCopy, unknownCodeCopy } from "./rules-copy.ts";

/**
 * Logic thuần của trang "Bộ rule log work" (093 D-7, mục UI). Form tách khỏi dữ liệu query: khởi tạo một lần từ dữ liệu đầu, rồi chỉ đổi khi
 * người dùng sửa, khi lưu thành công, khi "Huỷ thay đổi" và khi "Tải bản mới nhất"; dữ liệu tải lại nền không bao giờ đổi form (`rulesReducer`,
 * action `background`). Mọi danh sách chuỗi là một `textarea`, mỗi dòng một mục; client gửi nguyên các dòng (kể cả dòng trống), server chuẩn hoá,
 * nên chỉ số `k` trong `path` lỗi = dòng `k + 1` của ô.
 *
 * 094: form còn có ô instruction (`state.instruction`, gốc `base.instruction`) và biết bộ đang xem (`setId`; `null` khi người dùng chưa có bộ
 * nào: lần lưu đầu tạo ngầm bộ, `setId` lấy từ response). Lưu gặp `404 rule_set_not_found` → `gone` (form giữ nguyên, Lưu vô hiệu).
 */

export const MAX_ROWS = 50;
export const MAX_WORK_TYPES = 20;

export interface WorkTypeForm {
  /** Khoá phía client: lỗi và focus gắn theo khoá, thêm/xoá không làm lỗi nhảy chỗ. */
  readonly key: string;
  readonly workType: string;
  readonly ticket: string;
}

export interface RowForm {
  readonly key: string;
  readonly project: string;
  readonly kind: ProjectKind;
  readonly defaultLogTicket: string;
  readonly workTypes: readonly WorkTypeForm[];
  readonly prefixes: string;
  readonly repos: string;
  readonly keywords: string;
  readonly patterns: string;
}

export type RulesForm = readonly RowForm[];

export type RowTextField = "project" | "defaultLogTicket" | "prefixes" | "repos" | "keywords" | "patterns";
export type WorkTypeField = "workType" | "ticket";

/** Phiên bản form đang làm gốc: `version` gửi làm `baseVersion`; `form`, `instruction` để so "có thay đổi". */
export interface RulesBase {
  readonly version: number | null;
  readonly savedAt: string | null;
  readonly form: RulesForm;
  /** Instruction của phiên bản gốc (dạng chuẩn). */
  readonly instruction: string;
}

/** Nguồn khởi tạo / tải lại form (094): bộ đang xem (`null`: chưa có bộ nào), phiên bản hiện hành (`null`: chưa có), instruction. */
export interface EditorSource {
  readonly setId: number | null;
  readonly ruleSet: RuleSetDto | null;
  readonly instruction: string;
}

/** Chi tiết bộ (`GET /rule-sets/:id`) → nguồn form; bộ chưa có phiên bản → `ruleSet: null` (trang "Chưa lưu lần nào"). */
export function sourceOfDetail(d: RuleSetDetailDto): EditorSource {
  const ruleSet = d.version === null || d.savedAt === null ? null : { id: d.id, version: d.version, savedAt: d.savedAt, rows: d.rows };
  return { setId: d.id, ruleSet, instruction: d.instruction };
}

/** Chưa có bộ nào (trang trống của 093). */
export const NO_SET_SOURCE: EditorSource = { setId: null, ruleSet: null, instruction: "" };

let seq = 0;
/** Khoá mới cho một thẻ dự án hoặc một hàng loại việc. */
export const newKey = (): string => `k${++seq}`;

export const emptyWorkType = (): WorkTypeForm => ({ key: newKey(), workType: "", ticket: "" });

/** Dự án mới: mọi ô trống, mặc định kiểu A (GATE 2 điểm 3). */
export const emptyRow = (): RowForm => ({
  key: newKey(),
  project: "",
  kind: "A",
  defaultLogTicket: "",
  workTypes: [],
  prefixes: "",
  repos: "",
  keywords: "",
  patterns: "",
});

const joinLines = (items: readonly string[]): string => items.join("\n");

function rowOf(m: ProjectMappingDto): RowForm {
  return {
    key: newKey(),
    project: m.project,
    kind: m.kind,
    defaultLogTicket: m.defaultLogTicket ?? "",
    workTypes: m.workTypeTickets.map((w) => ({ key: newKey(), workType: w.workType, ticket: w.ticket })),
    prefixes: joinLines(m.signals.jiraPrefixes),
    repos: joinLines(m.signals.repos),
    keywords: joinLines(m.signals.keywords),
    patterns: joinLines(m.referencePatterns),
  };
}

export function formOf(ruleSet: RuleSetDto | null): RulesForm {
  return ruleSet === null ? [] : ruleSet.rows.map(rowOf);
}

export function baseOf(ruleSet: RuleSetDto | null, instruction = ""): RulesBase {
  return ruleSet === null
    ? { version: null, savedAt: null, form: [], instruction }
    : { version: ruleSet.version, savedAt: ruleSet.savedAt, form: formOf(ruleSet), instruction };
}

/** Một `textarea` → các dòng, giữ dòng trống (server bỏ). Ô trống hẳn → `[]`. */
export function linesOf(text: string): string[] {
  return text === "" ? [] : text.split(/\r?\n/);
}

/**
 * Thân `PUT /rules`: chuỗi thô; ticket log mặc định trống → `null`. `extra` (094): `ruleSetId` khi đang xem một bộ (không có khoá khi
 * chưa có bộ nào), `instruction` nguyên văn ô (server chuẩn hoá).
 */
export function payloadOf(baseVersion: number | null, form: RulesForm, extra?: { readonly ruleSetId: number | null; readonly instruction: string }): SaveRulesBody {
  return {
    ...(extra !== undefined && extra.ruleSetId !== null ? { ruleSetId: extra.ruleSetId } : {}),
    baseVersion,
    rows: form.map((r) => ({
      project: r.project,
      kind: r.kind,
      defaultLogTicket: r.defaultLogTicket.trim() === "" ? null : r.defaultLogTicket,
      workTypeTickets: r.workTypes.map((w) => ({ workType: w.workType, ticket: w.ticket })),
      signals: { jiraPrefixes: linesOf(r.prefixes), repos: linesOf(r.repos), keywords: linesOf(r.keywords) },
      referencePatterns: linesOf(r.patterns),
    })),
    ...(extra !== undefined ? { instruction: extra.instruction } : {}),
  };
}

const contentOf = (form: RulesForm): string =>
  JSON.stringify(form.map(({ key: _k, workTypes, ...rest }) => ({ ...rest, workTypes: workTypes.map(({ key: _w, ...w }) => w) })));

/** Hai form cùng nội dung (bỏ qua khoá phía client). */
export function sameForm(a: RulesForm, b: RulesForm): boolean {
  return contentOf(a) === contentOf(b);
}

// ---- Giờ VN ----

const p2 = (n: number): string => String(n).padStart(2, "0");
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** "HH:mm DD/MM/YYYY" giờ VN bằng số học UTC+7 cố định trên chuỗi ISO, không dùng múi giờ trình duyệt. ISO hỏng → nguyên chuỗi. */
export function vnTimeLabel(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const d = new Date(ms + VN_OFFSET_MS);
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} ${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** Dòng đầu trang (`worklog-rules-version`). */
export function headerText(base: RulesBase): string {
  return base.version === null || base.savedAt === null ? copy.neverSaved : copy.header(base.version, vnTimeLabel(base.savedAt));
}

export function conflictBody(current: VersionStamp | null): string {
  return current === null ? copy.conflict.bodyNoVersion : copy.conflict.body(current.version, vnTimeLabel(current.savedAt));
}

// ---- Lỗi theo ô ----

/** Ô nhận lỗi: `rows` (dưới nút Thêm dự án), `<rowKey>/<field>`, `<rowKey>/workTypes` hoặc `<rowKey>/<wtKey>/<workType|ticket>`. */
export type FieldId = string;

export const rowFieldId = (rowKey: string, field: RowTextField | "workTypes"): FieldId => `${rowKey}/${field}`;
export const workTypeFieldId = (rowKey: string, wtKey: string, field: WorkTypeField): FieldId => `${rowKey}/${wtKey}/${field}`;
export const ROWS_FIELD: FieldId = "rows";
/** Ô instruction (094): lỗi path `instruction`, đứng trước mọi lỗi `rows…`. */
export const INSTRUCTION_FIELD: FieldId = "instruction";

export interface FieldError {
  /** Khoá React, duy nhất trong danh sách. */
  readonly id: string;
  readonly path: string;
  readonly code: string;
  /** `null`: path không ứng ô nào (vd `rows.i.kind`), chỉ tính vào "Có N lỗi". */
  readonly field: FieldId | null;
  readonly text: string;
}

type CopyField = "instruction" | "rows" | "project" | "defaultLogTicket" | "workTypes" | "workType" | "ticket" | "prefixes" | "repos" | "keywords" | "patterns";

const TOO_LONG: Partial<Record<CopyField, number>> = { instruction: MAX_INSTRUCTION_LENGTH, project: 100, workType: 100, keywords: 100, repos: 200, patterns: 300 };

/** Câu lỗi theo ô + mã (mục "Copy chính xác"); `line` = số dòng của ô nhiều dòng (lỗi theo phần tử). */
export function errorText(field: CopyField | null, code: string, line: number | null): string {
  let text: string;
  if (code === "required") {
    text = field === "project" ? requiredCopy.project : field === "workType" ? requiredCopy.workType : field === "ticket" ? requiredCopy.ticket : requiredCopy.other;
  } else if (code === "too_long") {
    const n = field === null ? undefined : TOO_LONG[field];
    text = n === undefined ? unknownCodeCopy : tooLongCopy(n);
  } else if (code === "too_many") {
    text =
      field === "rows"
        ? tooManyCopy.rows
        : field === "workTypes"
          ? tooManyCopy.workTypes
          : field === "patterns"
            ? tooManyCopy.patterns
            : field === "prefixes" || field === "repos" || field === "keywords"
              ? tooManyCopy.signals
              : unknownCodeCopy;
  } else {
    text = codeCopy[code] ?? unknownCodeCopy;
  }
  return line === null ? text : `${copy.linePrefix(line)}${text}`;
}

const SIGNAL_FIELD: Readonly<Record<string, RowTextField>> = { jiraPrefixes: "prefixes", repos: "repos", keywords: "keywords" };

/** `path` của server → ô (theo khoá client của form đã gửi) + câu lỗi. */
function locate(path: string, code: string, form: RulesForm): { readonly field: FieldId | null; readonly text: string } {
  if (path === "rows") return { field: ROWS_FIELD, text: errorText("rows", code, null) };
  if (path === "instruction") return { field: INSTRUCTION_FIELD, text: errorText("instruction", code, null) };
  const parts = path.split(".");
  const idx = (s: string | undefined): number | null => (s !== undefined && /^\d+$/.test(s) ? Number(s) : null);
  const i = parts[0] === "rows" ? idx(parts[1]) : null;
  const row = i === null ? undefined : form[i];
  if (row === undefined) return { field: null, text: errorText(null, code, null) };
  const rest = parts.slice(2);
  const [head, a, b, c] = rest;
  if ((head === "project" || head === "defaultLogTicket") && rest.length === 1) return { field: rowFieldId(row.key, head), text: errorText(head, code, null) };
  if (head === "workTypeTickets") {
    if (rest.length === 1) return { field: rowFieldId(row.key, "workTypes"), text: errorText("workTypes", code, null) };
    const j = idx(a);
    const wt = j === null ? undefined : row.workTypes[j];
    if (wt !== undefined && (b === "workType" || b === "ticket") && rest.length === 3) return { field: workTypeFieldId(row.key, wt.key, b), text: errorText(b, code, null) };
  }
  if (head === "signals" && a !== undefined && SIGNAL_FIELD[a] !== undefined) {
    const f = SIGNAL_FIELD[a]!;
    if (rest.length === 2) return { field: rowFieldId(row.key, f), text: errorText(f, code, null) };
    const k = idx(b);
    if (k !== null && rest.length === 3 && c === undefined) return { field: rowFieldId(row.key, f), text: errorText(f, code, k + 1) };
  }
  if (head === "referencePatterns") {
    if (rest.length === 1) return { field: rowFieldId(row.key, "patterns"), text: errorText("patterns", code, null) };
    const k = idx(a);
    if (k !== null && rest.length === 2) return { field: rowFieldId(row.key, "patterns"), text: errorText("patterns", code, k + 1) };
  }
  return { field: null, text: errorText(null, code, null) };
}

/** `issues` của `400 invalid_rule_set` → lỗi theo ô, giữ thứ tự server (thứ tự path, nên lỗi của một ô theo thứ tự dòng). */
export function fieldErrorsOf(issues: readonly RuleSetIssue[], form: RulesForm): FieldError[] {
  return issues.map((issue, n) => ({ id: `e${n}`, path: issue.path, code: issue.code, ...locate(issue.path, issue.code, form) }));
}

export const errorsFor = (errors: readonly FieldError[], field: FieldId): FieldError[] => errors.filter((e) => e.field === field);

// ---- Trạng thái trang (reducer) ----

export type SaveErrorKind = "app_error" | "reload_failed";

export interface RulesEditorState {
  /** Bộ đang xem (094); `null` khi chưa có bộ nào, thành id bộ tạo ngầm sau lần lưu đầu. */
  readonly setId: number | null;
  readonly base: RulesBase;
  readonly form: RulesForm;
  /** Giá trị ô instruction (nguyên văn người dùng gõ). */
  readonly instruction: string;
  readonly errors: readonly FieldError[];
  /** Câu sau `200` (ẩn khi form có thay đổi trở lại, `savedVisible`). */
  readonly saved: { readonly version: number; readonly changed: boolean } | null;
  readonly conflict: { readonly current: VersionStamp | null } | null;
  readonly saveError: SaveErrorKind | null;
  /** Lưu đã gặp `404 rule_set_not_found` (094): Notice set-gone, Lưu vô hiệu, form giữ nguyên. */
  readonly gone: boolean;
  /**
   * 098: `errors` đến từ lần xem lại instruction bị chặn (`400 invalid_rule_set`), không từ lần lưu: thanh lưu hiện câu "AI chưa xem được"
   * (`worklog-rules-review-blocked`) thay cho câu "chưa lưu" của 093. Lần lưu sau (hay tải lại, huỷ thay đổi) đặt lại `false`.
   */
  readonly reviewBlocked: boolean;
}

export type RulesAction =
  | { readonly type: "set_instruction"; readonly value: string }
  | { readonly type: "set_row_field"; readonly rowKey: string; readonly field: RowTextField; readonly value: string }
  | { readonly type: "set_kind"; readonly rowKey: string; readonly kind: ProjectKind }
  | { readonly type: "set_work_type_field"; readonly rowKey: string; readonly wtKey: string; readonly field: WorkTypeField; readonly value: string }
  | { readonly type: "add_row"; readonly row: RowForm }
  | { readonly type: "remove_row"; readonly rowKey: string }
  | { readonly type: "add_work_type"; readonly rowKey: string; readonly workType: WorkTypeForm }
  | { readonly type: "remove_work_type"; readonly rowKey: string; readonly wtKey: string }
  | { readonly type: "save_start" }
  /** `sentInstruction`: instruction đã gửi (094); sau `200` form lấy dạng chuẩn của nó. Vắng → giữ instruction gốc. */
  | { readonly type: "save_result"; readonly outcome: SaveRulesOutcome; readonly sent: RulesForm; readonly sentInstruction?: string }
  | { readonly type: "discard" }
  /** "Tải bản mới nhất". `instruction`/`setId` vắng → `""` / id của `ruleSet` (hoặc giữ bộ đang xem). */
  | { readonly type: "reloaded"; readonly ruleSet: RuleSetDto | null; readonly instruction?: string; readonly setId?: number | null }
  /** Tải bản mới nhất gặp 404: bộ đã bị xoá ở nơi khác. */
  | { readonly type: "reload_gone" }
  | { readonly type: "reload_failed" }
  /** Dữ liệu query tải lại nền (focus, chủ đề đẩy, nối lại luồng): không bao giờ đổi form hay phiên bản gốc. */
  | { readonly type: "background"; readonly ruleSet: RuleSetDto | null }
  /** 098 "Dùng bản này": ô Instruction = dạng chuẩn của đề xuất; không đổi bảng; không request. */
  | { readonly type: "use_proposal"; readonly value: string }
  /** 098: xem lại bị chặn vì bộ rule có lỗi (`400 invalid_rule_set`): lỗi theo ô như khi lưu, theo form đã gửi. */
  | { readonly type: "review_invalid"; readonly issues: readonly RuleSetIssue[]; readonly sent: RulesForm }
  /** 098: server đã kiểm bộ rule hợp lệ (có kết quả, Notice AI, hoặc lỗi gọi AI): câu "chưa xem được" và lỗi theo ô của lần chặn trước mất. */
  | { readonly type: "review_passed" };

export function editorStateOf(source: EditorSource): RulesEditorState {
  const base = baseOf(source.ruleSet, source.instruction);
  return { setId: source.setId, base, form: base.form, instruction: base.instruction, errors: [], saved: null, conflict: null, saveError: null, gone: false, reviewBlocked: false };
}

/** Khởi tạo từ một `RuleSetDto` của 093 (instruction rỗng). */
export function initialEditorState(ruleSet: RuleSetDto | null): RulesEditorState {
  return editorStateOf({ setId: ruleSet?.id ?? null, ruleSet, instruction: "" });
}

const mapRow = (form: RulesForm, rowKey: string, f: (r: RowForm) => RowForm): RulesForm => form.map((r) => (r.key === rowKey ? f(r) : r));

const without = (errors: readonly FieldError[], drop: (field: FieldId) => boolean): readonly FieldError[] => {
  const next = errors.filter((e) => e.field === null || !drop(e.field));
  return next.length === errors.length ? errors : next;
};

export function rulesReducer(state: RulesEditorState, action: RulesAction): RulesEditorState {
  switch (action.type) {
    case "set_instruction":
      return { ...state, instruction: action.value, errors: without(state.errors, (f) => f === INSTRUCTION_FIELD) };
    case "set_row_field": {
      const id = rowFieldId(action.rowKey, action.field);
      return {
        ...state,
        form: mapRow(state.form, action.rowKey, (r) => ({ ...r, [action.field]: action.value })),
        errors: without(state.errors, (f) => f === id),
      };
    }
    case "set_kind": {
      // Sang kiểu A thì ticket mặc định hết bắt buộc: lỗi `log_ticket_required` cũ của ô đó mất (số lỗi theo sau); lỗi khác của ô giữ nguyên.
      const ticketId = rowFieldId(action.rowKey, "defaultLogTicket");
      const errors = action.kind === "A" ? state.errors.filter((e) => !(e.field === ticketId && e.code === "log_ticket_required")) : state.errors;
      return {
        ...state,
        form: mapRow(state.form, action.rowKey, (r) => ({ ...r, kind: action.kind })),
        errors: errors.length === state.errors.length ? state.errors : errors,
      };
    }
    case "set_work_type_field": {
      const id = workTypeFieldId(action.rowKey, action.wtKey, action.field);
      return {
        ...state,
        form: mapRow(state.form, action.rowKey, (r) => ({
          ...r,
          workTypes: r.workTypes.map((w) => (w.key === action.wtKey ? { ...w, [action.field]: action.value } : w)),
        })),
        errors: without(state.errors, (f) => f === id),
      };
    }
    case "add_row":
      if (state.form.length >= MAX_ROWS) return state;
      return { ...state, form: [...state.form, action.row], errors: without(state.errors, (f) => f === ROWS_FIELD) };
    case "remove_row":
      return {
        ...state,
        form: state.form.filter((r) => r.key !== action.rowKey),
        errors: without(state.errors, (f) => f === ROWS_FIELD || f.startsWith(`${action.rowKey}/`)),
      };
    case "add_work_type": {
      const listId = rowFieldId(action.rowKey, "workTypes");
      return {
        ...state,
        form: mapRow(state.form, action.rowKey, (r) => (r.workTypes.length >= MAX_WORK_TYPES ? r : { ...r, workTypes: [...r.workTypes, action.workType] })),
        errors: without(state.errors, (f) => f === listId),
      };
    }
    case "remove_work_type": {
      const listId = rowFieldId(action.rowKey, "workTypes");
      const prefix = `${action.rowKey}/${action.wtKey}/`;
      return {
        ...state,
        form: mapRow(state.form, action.rowKey, (r) => ({ ...r, workTypes: r.workTypes.filter((w) => w.key !== action.wtKey) })),
        errors: without(state.errors, (f) => f === listId || f.startsWith(prefix)),
      };
    }
    case "save_start":
      return { ...state, saved: null, saveError: null };
    case "save_result": {
      const o = action.outcome;
      switch (o.kind) {
        case "saved": {
          const instruction = action.sentInstruction === undefined ? state.base.instruction : normalizeInstruction(action.sentInstruction);
          const base = baseOf(o.ruleSet, instruction);
          return {
            setId: o.ruleSet.id,
            base,
            form: base.form,
            instruction,
            errors: [],
            saved: { version: o.ruleSet.version, changed: o.changed },
            conflict: null,
            saveError: null,
            gone: false,
            reviewBlocked: false,
          };
        }
        case "invalid":
          return { ...state, errors: fieldErrorsOf(o.issues, action.sent), saveError: null, reviewBlocked: false };
        case "conflict":
          return { ...state, errors: [], conflict: { current: o.current }, saveError: null };
        case "set_gone":
          return { ...state, errors: [], conflict: null, saveError: null, gone: true };
        case "app_error":
          return { ...state, saveError: "app_error" };
      }
      return state;
    }
    case "discard":
      return { ...state, form: state.base.form, instruction: state.base.instruction, errors: [], saved: null, saveError: null, reviewBlocked: false };
    case "reloaded": {
      const instruction = action.instruction ?? "";
      const base = baseOf(action.ruleSet, instruction);
      const setId = action.setId !== undefined ? action.setId : (action.ruleSet?.id ?? state.setId);
      return { setId, base, form: base.form, instruction, errors: [], saved: null, conflict: null, saveError: null, gone: false, reviewBlocked: false };
    }
    case "reload_gone":
      return { ...state, conflict: null, saveError: null, gone: true };
    case "reload_failed":
      return { ...state, saveError: "reload_failed" };
    case "background":
      return state;
    case "use_proposal":
      return { ...state, instruction: normalizeInstruction(action.value), errors: without(state.errors, (f) => f === INSTRUCTION_FIELD) };
    case "review_invalid":
      return { ...state, errors: fieldErrorsOf(action.issues, action.sent), saved: null, saveError: null, reviewBlocked: true };
    case "review_passed":
      return state.reviewBlocked ? { ...state, errors: [], reviewBlocked: false } : state;
  }
}

/** "Có thay đổi" = form (bảng dự án hoặc ô instruction) khác phiên bản gốc. */
export const isDirty = (s: RulesEditorState): boolean => s.instruction !== s.base.instruction || !sameForm(s.form, s.base.form);

/** Câu đã lưu hiện tới khi form có thay đổi trở lại. */
export const savedVisible = (s: RulesEditorState): boolean => s.saved !== null && !isDirty(s);

/** Trạng thái trang (`data-state` của `worklog-rules`): có dữ liệu là `ready`, kể cả khi lần tải lại nền lỗi. */
export function pageStateOf(hasData: boolean, isError: boolean): "loading" | "load_error" | "ready" {
  if (hasData) return "ready";
  return isError ? "load_error" : "loading";
}

/** Số dòng hiện của `textarea`: tối thiểu 3. */
export const textareaRows = (text: string): number => Math.max(3, text.split("\n").length);
