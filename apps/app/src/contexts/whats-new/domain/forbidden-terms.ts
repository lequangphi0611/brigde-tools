/**
 * Từ cấm Có gì mới (122, D-6; epic G5; ADR-0059 mục 4). Áp cho `text` của mục (nháp và đợt), không cho lý do `noNote` hay `id`.
 * Agent soạn (123) và gom (124) đọc file này. Chặn nhầm chữ người dùng thật thấy → sửa danh sách trong PR, ghi lý do vào ADR-0059.
 * Không cấm chữ đang có trên UI: API, AI, Key AI, LiteLLM, GitHub, Jira, Inbox, Backlog, token, pull request (Backlog: "Pull request và
 * draft issue không hiển thị ở đây."); không cấm dấu `/` trơn, mã HTTP trong ngoặc ("(401)"). "PR" vẫn cấm (ngoại lệ có chủ ý: ADR-0059).
 */
export const WHATS_NEW_FORBIDDEN_TERMS: readonly string[] = [
  "ADR",
  "bounded context",
  "context",
  "migration",
  "refactor",
  "schema",
  "endpoint",
  "route",
  "middleware",
  "commit",
  "merge",
  "PR",
  "spec",
  "story",
  "e2e",
  "unit test",
  "test",
  "typecheck",
  "SQLite",
  "database",
  "DB",
  "aggregate",
  "invariant",
  "domain event",
  "event",
  "port",
  "adapter",
  "repository",
  "harness",
  "composition root",
  "zod",
  "Hono",
  "Vitest",
  "Playwright",
  "TypeScript",
  "Vite",
  "React",
  "pnpm",
  "npm",
  "JSON",
  "CSS",
  "frontend",
  "backend",
  "deploy",
  "rollback",
  "stack trace",
];

/**
 * Ranh giới từ theo Unicode: trước/sau không phải chữ, dấu tổ hợp, số hay `_` (cờ `u`). Không dùng `\\b` của JS: nó chỉ hiểu ASCII
 * nên coi chữ có dấu tiếng Việt ("ể", "ạ") và dấu tổ hợp (NFD) là ranh giới.
 */
const WORD = "\\p{L}\\p{M}\\p{N}_";
const BEFORE = `(?<![${WORD}])`;
const AFTER = `(?![${WORD}])`;

export interface WhatsNewForbiddenPattern {
  readonly name: string;
  readonly pattern: RegExp;
}

/** Mẫu kỹ thuật (cờ `g` để lấy mọi chỗ khớp). camelCase phân biệt hoa thường; mẫu khác không. */
export const WHATS_NEW_FORBIDDEN_PATTERNS: readonly WhatsNewForbiddenPattern[] = [
  { name: "tên file", pattern: new RegExp(`[\\p{L}\\p{N}_-]*\\.(?:ts|tsx|js|mjs|json|md|css|sql|ya?ml)${AFTER}`, "giu") },
  { name: "đường dẫn mã nguồn", pattern: new RegExp(`${BEFORE}(?:apps|docs|packages|scripts|e2e|src)\\/|\\.claude\\/|\\/api\\/|\\/__test__`, "giu") },
  { name: "định danh camelCase", pattern: new RegExp(`${BEFORE}[a-z]+[A-Z][\\p{L}\\p{N}_]*`, "gu") },
  { name: "định danh snake_case", pattern: new RegExp(`${BEFORE}[a-z0-9]+_[a-z0-9_]+${AFTER}`, "giu") },
  // Mã HTTP trơn 400–599 trong ngoặc ("Key bị từ chối (401)") là chữ UI hiện có, không phải số story (ADR-0059 Ghi nhận).
  { name: "số story trong ngoặc", pattern: /\((?![45]\d\d\))\d{3}[a-z]?\)/giu },
];

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const TERM_PATTERNS: readonly { readonly term: string; readonly pattern: RegExp }[] = WHATS_NEW_FORBIDDEN_TERMS.map((term) => ({
  term,
  pattern: new RegExp(`${BEFORE}${term.split(/\s+/).map(escapeRegExp).join("\\s+")}${AFTER}`, "iu"),
}));

/** Một chỗ bị bắt: `term` (label = từ trong danh sách) hoặc `pattern` (label = tên mẫu, `match` = đoạn khớp). */
export interface ForbiddenHit {
  readonly kind: "term" | "pattern";
  readonly label: string;
  readonly match: string;
}

/** Mọi từ cấm và mẫu cấm có trong `text` (thứ tự: từ theo danh sách, rồi mẫu). Rỗng = sạch. */
export function forbiddenTermsIn(text: string): ForbiddenHit[] {
  const hits: ForbiddenHit[] = [];
  for (const { term, pattern } of TERM_PATTERNS) {
    const m = pattern.exec(text);
    if (m) hits.push({ kind: "term", label: term, match: m[0] });
  }
  for (const { name, pattern } of WHATS_NEW_FORBIDDEN_PATTERNS) {
    for (const m of text.matchAll(pattern)) hits.push({ kind: "pattern", label: name, match: m[0] });
  }
  return hits;
}

/** Mô tả ngắn cho thông báo lỗi: từ → `"migration"`; mẫu → `tên file "inbox-sections.ts"`. */
export function describeForbiddenHit(hit: ForbiddenHit): string {
  return hit.kind === "term" ? `"${hit.label}"` : `${hit.label} "${hit.match}"`;
}
