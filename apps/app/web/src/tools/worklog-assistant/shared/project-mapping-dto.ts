/**
 * Một dòng bảng dự án dạng chuẩn (`ProjectMappingDto`, 093 D-6), khai báo lại ở web (không import server). Dùng chung cho trang bộ rule
 * (093/094) và bộ rule được share (100: bản xem trước của chủ, danh sách/chi tiết của người xem).
 */
export type ProjectKind = "A" | "B";

export interface WorkTypeTicketDto {
  readonly workType: string;
  readonly ticket: string;
}

export interface ProjectMappingDto {
  readonly project: string;
  readonly kind: ProjectKind;
  readonly defaultLogTicket: string | null;
  readonly workTypeTickets: readonly WorkTypeTicketDto[];
  readonly signals: { readonly jiraPrefixes: readonly string[]; readonly repos: readonly string[]; readonly keywords: readonly string[] };
  readonly referencePatterns: readonly string[];
}

export const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === "string";
const isStringList = (x: unknown): x is string[] => Array.isArray(x) && x.every(isString);

/** JSON thô → `ProjectMappingDto`; sai dạng → `null`. */
export function parseProjectMapping(json: unknown): ProjectMappingDto | null {
  if (!isObject(json) || !isString(json.project) || (json.kind !== "A" && json.kind !== "B")) return null;
  if (!(json.defaultLogTicket === null || isString(json.defaultLogTicket))) return null;
  if (!Array.isArray(json.workTypeTickets)) return null;
  const workTypeTickets: WorkTypeTicketDto[] = [];
  for (const w of json.workTypeTickets) {
    if (!isObject(w) || !isString(w.workType) || !isString(w.ticket)) return null;
    workTypeTickets.push({ workType: w.workType, ticket: w.ticket });
  }
  const s = json.signals;
  if (!isObject(s) || !isStringList(s.jiraPrefixes) || !isStringList(s.repos) || !isStringList(s.keywords)) return null;
  if (!isStringList(json.referencePatterns)) return null;
  return {
    project: json.project,
    kind: json.kind,
    defaultLogTicket: json.defaultLogTicket,
    workTypeTickets,
    signals: { jiraPrefixes: [...s.jiraPrefixes], repos: [...s.repos], keywords: [...s.keywords] },
    referencePatterns: [...json.referencePatterns],
  };
}

/** Danh sách dòng; một dòng sai dạng → `null`. */
export function parseProjectMappings(json: unknown): ProjectMappingDto[] | null {
  if (!Array.isArray(json)) return null;
  const rows: ProjectMappingDto[] = [];
  for (const r of json) {
    const m = parseProjectMapping(r);
    if (m === null) return null;
    rows.push(m);
  }
  return rows;
}
