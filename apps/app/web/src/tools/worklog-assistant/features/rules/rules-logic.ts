import type { ProjectKind, ProjectMappingDto, RuleSetDto, RuleSetIssue, SaveRulesBody, SaveRulesOutcome, VersionStamp } from "./api.ts";
import { codeCopy, copy, requiredCopy, tooLongCopy, tooManyCopy, unknownCodeCopy } from "./rules-copy.ts";

/**
 * Logic thuần của trang "Bộ rule log work" (093 D-7, mục UI). Form tách khỏi dữ liệu query: khởi tạo một lần từ dữ liệu đầu, rồi chỉ đổi khi
 * người dùng sửa, khi lưu thành công, khi "Huỷ thay đổi" và khi "Tải bản mới nhất"; dữ liệu tải lại nền không bao giờ đổi form (`rulesReducer`,
 * action `background`). Mọi danh sách chuỗi là một `textarea`, mỗi dòng một mục; client gửi nguyên các dòng (kể cả dòng trống), server chuẩn hoá,
 * nên chỉ số `k` trong `path` lỗi = dòng `k + 1` của ô.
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

/** Phiên bản form đang làm gốc: `version` gửi làm `baseVersion`; `form` để so "có thay đổi". */
export interface RulesBase {
  readonly version: number | null;
  readonly savedAt: string | null;
  readonly form: RulesForm;
}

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

export function baseOf(ruleSet: RuleSetDto | null): RulesBase {
  return ruleSet === null ? { version: null, savedAt: null, form: [] } : { version: ruleSet.version, savedAt: ruleSet.savedAt, form: formOf(ruleSet) };
}

/** Một `textarea` → các dòng, giữ dòng trống (server bỏ). Ô trống hẳn → `[]`. */
export function linesOf(text: string): string[] {
  return text === "" ? [] : text.split(/\r?\n/);
}

/** Thân `PUT /rules`: chuỗi thô; ticket log mặc định trống → `null`. */
export function payloadOf(baseVersion: number | null, form: RulesForm): SaveRulesBody {
  return {
    baseVersion,
    rows: form.map((r) => ({
      project: r.project,
      kind: r.kind,
      defaultLogTicket: r.defaultLogTicket.trim() === "" ? null : r.defaultLogTicket,
      workTypeTickets: r.workTypes.map((w) => ({ workType: w.workType, ticket: w.ticket })),
      signals: { jiraPrefixes: linesOf(r.prefixes), repos: linesOf(r.repos), keywords: linesOf(r.keywords) },
      referencePatterns: linesOf(r.patterns),
    })),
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

export interface FieldError {
  /** Khoá React, duy nhất trong danh sách. */
  readonly id: string;
  readonly path: string;
  readonly code: string;
  /** `null`: path không ứng ô nào (vd `rows.i.kind`), chỉ tính vào "Có N lỗi". */
  readonly field: FieldId | null;
  readonly text: string;
}

type CopyField = "rows" | "project" | "defaultLogTicket" | "workTypes" | "workType" | "ticket" | "prefixes" | "repos" | "keywords" | "patterns";

const TOO_LONG: Partial<Record<CopyField, number>> = { project: 100, workType: 100, keywords: 100, repos: 200, patterns: 300 };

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
  readonly base: RulesBase;
  readonly form: RulesForm;
  readonly errors: readonly FieldError[];
  /** Câu sau `200` (ẩn khi form có thay đổi trở lại, `savedVisible`). */
  readonly saved: { readonly version: number; readonly changed: boolean } | null;
  readonly conflict: { readonly current: VersionStamp | null } | null;
  readonly saveError: SaveErrorKind | null;
}

export type RulesAction =
  | { readonly type: "set_row_field"; readonly rowKey: string; readonly field: RowTextField; readonly value: string }
  | { readonly type: "set_kind"; readonly rowKey: string; readonly kind: ProjectKind }
  | { readonly type: "set_work_type_field"; readonly rowKey: string; readonly wtKey: string; readonly field: WorkTypeField; readonly value: string }
  | { readonly type: "add_row"; readonly row: RowForm }
  | { readonly type: "remove_row"; readonly rowKey: string }
  | { readonly type: "add_work_type"; readonly rowKey: string; readonly workType: WorkTypeForm }
  | { readonly type: "remove_work_type"; readonly rowKey: string; readonly wtKey: string }
  | { readonly type: "save_start" }
  | { readonly type: "save_result"; readonly outcome: SaveRulesOutcome; readonly sent: RulesForm }
  | { readonly type: "discard" }
  | { readonly type: "reloaded"; readonly ruleSet: RuleSetDto | null }
  | { readonly type: "reload_failed" }
  /** Dữ liệu query tải lại nền (focus, chủ đề đẩy, nối lại luồng): không bao giờ đổi form hay phiên bản gốc. */
  | { readonly type: "background"; readonly ruleSet: RuleSetDto | null };

export function initialEditorState(ruleSet: RuleSetDto | null): RulesEditorState {
  const base = baseOf(ruleSet);
  return { base, form: base.form, errors: [], saved: null, conflict: null, saveError: null };
}

const mapRow = (form: RulesForm, rowKey: string, f: (r: RowForm) => RowForm): RulesForm => form.map((r) => (r.key === rowKey ? f(r) : r));

const without = (errors: readonly FieldError[], drop: (field: FieldId) => boolean): readonly FieldError[] => {
  const next = errors.filter((e) => e.field === null || !drop(e.field));
  return next.length === errors.length ? errors : next;
};

export function rulesReducer(state: RulesEditorState, action: RulesAction): RulesEditorState {
  switch (action.type) {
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
          const base = baseOf(o.ruleSet);
          return { base, form: base.form, errors: [], saved: { version: o.ruleSet.version, changed: o.changed }, conflict: null, saveError: null };
        }
        case "invalid":
          return { ...state, errors: fieldErrorsOf(o.issues, action.sent), saveError: null };
        case "conflict":
          return { ...state, errors: [], conflict: { current: o.current }, saveError: null };
        case "app_error":
          return { ...state, saveError: "app_error" };
      }
      return state;
    }
    case "discard":
      return { ...state, form: state.base.form, errors: [], saved: null, saveError: null };
    case "reloaded": {
      const base = baseOf(action.ruleSet);
      return { base, form: base.form, errors: [], saved: null, conflict: null, saveError: null };
    }
    case "reload_failed":
      return { ...state, saveError: "reload_failed" };
    case "background":
      return state;
  }
}

/** "Có thay đổi" = form khác form dựng từ phiên bản gốc. */
export const isDirty = (s: RulesEditorState): boolean => !sameForm(s.form, s.base.form);

/** Câu đã lưu hiện tới khi form có thay đổi trở lại. */
export const savedVisible = (s: RulesEditorState): boolean => s.saved !== null && !isDirty(s);

/** Trạng thái trang (`data-state` của `worklog-rules`): có dữ liệu là `ready`, kể cả khi lần tải lại nền lỗi. */
export function pageStateOf(hasData: boolean, isError: boolean): "loading" | "load_error" | "ready" {
  if (hasData) return "ready";
  return isError ? "load_error" : "loading";
}

/** Số dòng hiện của `textarea`: tối thiểu 3. */
export const textareaRows = (text: string): number => Math.max(3, text.split("\n").length);
