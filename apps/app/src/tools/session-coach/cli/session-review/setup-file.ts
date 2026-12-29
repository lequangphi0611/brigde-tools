import { isMaskable } from "../../contexts/session-reading/domain/private-terms.ts";
import { parseAllowedProject, type AllowedProjectProblem } from "../../contexts/session-reading/domain/project-access.ts";
import { parseSessionSource, type SessionSource, type SourceRejection } from "../../contexts/session-reading/domain/session-source.ts";

/**
 * File cài đặt của `session-review` (203 AC-1, AC-2): tool điền sẵn nguồn và dự án tìm thấy, admin chỉ đánh dấu. Viết cho người mở bằng Notepad,
 * nên không phải JSON: đường dẫn Windows không cần nhân đôi dấu `\`, thừa một dấu phẩy không làm hỏng cả file.
 */
export const SETUP_FILE = "review-setup.txt";
const MAX_LINES = 5_000;
const MAX_TERMS = 500;
const MAX_TERM_CHARS = 200;

export interface SetupChoice {
  readonly on: boolean;
  readonly path: string;
}

export interface SetupProject extends SetupChoice {
  /** Dòng chú thích phía trên, do tool viết. */
  readonly about?: string;
}

export interface SetupContent {
  readonly sources: readonly SetupChoice[];
  readonly projects: readonly SetupProject[];
  readonly terms: readonly string[];
  /** Chú thích cho người đọc, vd distro đang tắt. */
  readonly notes?: readonly string[];
}

export interface ReviewSetup {
  readonly sources: readonly SessionSource[];
  readonly allowed: ReadonlyArray<readonly string[]>;
  /** Dự án có trong file mà chưa đánh dấu: không đọc, kể cả khi thư mục chứa nó đã được đánh dấu. */
  readonly denied: ReadonlyArray<readonly string[]>;
  /** Dòng của từng dự án trong file, cùng thứ tự với `allowed`. */
  readonly allowedLines: readonly number[];
  /** Đã tách theo dấu phẩy và bỏ nháy, dấu `[x]`. */
  readonly terms: readonly string[];
}

export type SetupProblem = { readonly line: number } & ({ readonly kind: "source"; readonly reason: SourceRejection } | { readonly kind: "project"; readonly reason: AllowedProjectProblem } | { readonly kind: "mark" | "place" | "term" | "term_unusable" | "term_brackets" | "term_note" | "too_long" });

export type SetupResult = { readonly ok: true; readonly setup: ReviewSetup } | { readonly ok: false; readonly problems: readonly SetupProblem[] };

const box = (c: SetupChoice): string => `[${c.on ? "x" : " "}] ${c.path}`;

/** Dòng ghi chú do tool viết ở mục 3. Dòng `#` khác ở đó có thể là từ admin tưởng đã khai. */
const TERM_NOTES = [
  "# Tên khách hàng, tên người, tên sản phẩm chưa công bố. Máy không tự nhận ra hết, nhất là tên viết thường.",
  "# Khai một lần là che mọi cách viết: hoa, thường, có dấu, không dấu.",
];

export function renderSetup(c: SetupContent): string {
  return [
    "# Cài đặt của session-review. File này chỉ nằm trên máy bạn, đừng gửi đi.",
    "# Đánh dấu bằng cách đổi [ ] thành [x], rồi lưu. Dòng bắt đầu bằng # là ghi chú.",
    "",
    "== 1. NGUỒN SESSION: tool đọc ở đây, trên máy này ==",
    ...(c.notes ?? []).map((n) => `# ${n}`),
    ...(c.sources.length === 0 ? ["# Chưa tìm thấy thư mục nào. Tự thêm, ví dụ: [x] //wsl.localhost/Ubuntu/home/ten/.claude/projects"] : c.sources.map(box)),
    "",
    "== 2. DỰ ÁN CHO AI ĐỌC: mặc định không dự án nào ==",
    "# Chỉ session nằm trọn trong các dự án có [x] mới được soi. Nên bắt đầu bằng 1 hoặc 2 dự án của riêng bạn.",
    "# Chọn một thư mục là chọn cả các thư mục con, trừ thư mục con có dòng [ ] riêng ở đây.",
    "# Nội dung gửi đi là câu bạn gõ, câu Claude trả lời, lời giao việc cho agent, đã che và cắt ngắn. Không có code hay kết quả lệnh.",
    ...(c.projects.length === 0 ? ["# Chưa tìm thấy dự án nào có session gần đây. Tự thêm, ví dụ: [x] /home/ten/du-an"] : c.projects.flatMap((p) => [...(p.about === undefined ? [] : [`# ${p.about}`]), box(p)])),
    "",
    "== 3. TỪ PHẢI CHE: mỗi dòng một từ hay cụm từ ==",
    ...TERM_NOTES,
    ...c.terms,
    "",
  ].join("\n");
}

type Line = { readonly n: number; readonly part: 1 | 2 | 3; readonly text: string };

function linesOf(text: string): { readonly lines: readonly Line[]; readonly problems: readonly SetupProblem[] } {
  const lines: Line[] = [];
  const problems: SetupProblem[] = [];
  let part: 0 | 1 | 2 | 3 = 0;
  for (const [i, raw] of text.replace(/^\uFEFF/, "").split(/\r?\n/).slice(0, MAX_LINES).entries()) {
    const t = raw.trim();
    if (t === "" || (t.startsWith("#") && (part !== 3 || TERM_NOTES.includes(t)))) continue;
    const head = /^==\s*([123])\./.exec(t)?.[1];
    if (head !== undefined) part = Number(head) as 1 | 2 | 3;
    else if (part === 0) problems.push({ line: i + 1, kind: "place" });
    else lines.push({ n: i + 1, part, text: t });
  }
  return { lines, problems };
}

/** `[x] đường dẫn`. Đường dẫn trơn do người dùng tự thêm thì coi là chọn; dấu lạ trong ngoặc thì hỏi lại thay vì đoán. */
function choice(text: string): SetupChoice | null {
  const m = /^\[([^\]]*)\]\s*(.*)$/.exec(text);
  const path = (m === null ? text : (m[2] as string)).trim().replace(/^"(.*)"$/, "$1");
  if (path === "") return null;
  if (m === null) return { on: true, path };
  const mark = (m[1] as string).trim().toLowerCase();
  return mark === "" ? { on: false, path } : mark === "x" ? { on: true, path } : null;
}

/** Số thứ tự, gạch đầu dòng, `[x]`: không phải một phần của từ. */
const BULLET = /^(?:\[[^\]]*\]|\d{1,3}[.)]|[-+*•–—]+)\s+/;
/**
 * Gõ kiểu nào thì ý cũng là "che chữ này": bỏ dấu đầu dòng, nháy, chữ đậm và ghi chú sau `#`; dấu phẩy, tab, `|` ngăn các từ. `A/B`, "A và B" có thể là
 * một tên hay hai tên, nên che cả cụm lẫn từng phần.
 */
function termsOf(text: string): readonly string[] {
  const bare = (t: string): string => t.replace(/^[\s"'“”‘’「」『』`.*_]+|[\s"'“”‘’「」『』`.*_]+$/g, "");
  return text
    .replace(BULLET, "")
    .replace(BULLET, "")
    .replace(/\s#.*$/, "")
    .split(/[,;、，；\t|・]/)
    .map(bare)
    .flatMap((t) => [t, ...t.split(/\s*\/\s*|\s+(?:và|với|and|&)\s+/i).map(bare).filter((p) => p !== t && isMaskable(p))])
    .filter((t, i, all) => t !== "" && all.indexOf(t) === i);
}

export function parseSetup(text: string, platform: string): SetupResult {
  const { lines, problems: misplaced } = linesOf(text);
  const problems: SetupProblem[] = [...misplaced];
  if (text.split("\n").length > MAX_LINES) problems.push({ line: MAX_LINES, kind: "too_long" });
  const sources = new Map<string, SessionSource>();
  const allowed: Array<readonly string[]> = [];
  const allowedLines: number[] = [];
  const denied: Array<readonly string[]> = [];
  const terms = new Set<string>();
  for (const l of lines) {
    if (l.part === 3) {
      const found = termsOf(l.text);
      if (l.text.startsWith("#")) problems.push({ line: l.n, kind: "term_note" });
      else if (found.some((t) => /[()[\]{}（）:=：]|->|→|\s[-–—]\s/.test(t))) problems.push({ line: l.n, kind: "term_brackets" });
      else if (found.length === 0 || !found.every(isMaskable)) problems.push({ line: l.n, kind: "term_unusable" });
      else if (found.some((t) => t.length > MAX_TERM_CHARS) || terms.size + found.length > MAX_TERMS) problems.push({ line: l.n, kind: "term" });
      else for (const t of found) terms.add(t);
      continue;
    }
    const c = choice(l.text);
    if (c === null) problems.push({ line: l.n, kind: "mark" });
    else if (!c.on) {
      if (l.part !== 2) continue;
      const r = parseAllowedProject(c.path);
      if (r.ok) denied.push(r.segments);
      // Không chọn cả thư mục người dùng thì không cần nói gì; đường dẫn không hiểu được thì có thể là chỗ admin muốn chặn.
      else if (r.reason !== "too_broad") problems.push({ line: l.n, kind: "project", reason: r.reason });
    } else if (l.part === 1) {
      const r = parseSessionSource(c.path, platform);
      if (r.ok) sources.set(keyOf(r.source.path), r.source);
      else problems.push({ line: l.n, kind: "source", reason: r.reason });
    } else {
      const r = parseAllowedProject(c.path);
      if (r.ok) {
        allowed.push(r.segments);
        allowedLines.push(l.n);
      } else problems.push({ line: l.n, kind: "project", reason: r.reason });
    }
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, setup: { sources: [...sources.values()], allowed, denied, allowedLines, terms: [...terms] } };
}

/** Windows không phân biệt hoa thường, Linux và WSL thì có: `/home/an/App` không phải `/home/an/app`. */
const keyOf = (p: string): string => {
  const path = p.replaceAll("\\", "/").replace(/\/+$/, "");
  return /^[A-Za-z]:/.test(path) ? path.toLowerCase() : path;
};

/** Tìm lại (`--setup`): thêm thứ mới thấy, giữ mọi dấu và từ đã khai, kể cả thứ lần này không thấy (distro đang tắt). */
export function mergeSetup(old: string | null, found: SetupContent): SetupContent {
  if (old === null) return found;
  const { lines } = linesOf(old);
  const before = (part: 1 | 2): readonly SetupChoice[] => lines.filter((l) => l.part === part).flatMap((l) => choice(l.text) ?? []);
  const merged = <T extends SetupChoice>(now: readonly T[], was: readonly SetupChoice[]): ReadonlyArray<T | SetupChoice> => {
    const marks = new Map<string, boolean>();
    // Hai dòng cùng một chỗ mà một dòng không chọn thì là không chọn.
    for (const c of was) marks.set(keyOf(c.path), c.on && marks.get(keyOf(c.path)) !== false);
    const known = new Set(now.map((c) => keyOf(c.path)));
    return [...now.map((c) => ({ ...c, on: marks.get(keyOf(c.path)) ?? c.on })), ...was.filter((c) => !known.has(keyOf(c.path)))];
  };
  return { ...found, sources: merged(found.sources, before(1)), projects: merged(found.projects, before(2)), terms: lines.filter((l) => l.part === 3).map((l) => l.text) };
}
