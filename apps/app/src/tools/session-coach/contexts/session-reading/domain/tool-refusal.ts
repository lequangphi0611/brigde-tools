import { withoutColors } from "./output-line.ts";

/**
 * Kết quả lỗi của tool shell **không** có dòng "Exit code N" (201 AC-13): do Claude Code viết ra, không phải output của lệnh. Câu nhận biết
 * đối chiếu với bản 2.1.358; bản khác đổi câu thì rơi vào `other` và được đếm, không mất im lặng.
 */
export type RefusalReason = "hook" | "permission" | "invalid_input" | "user_refused" | "cancelled" | "other";

/** `missing`, `unexpected`, `wrong_type`: tham số của lời gọi; `rejected`: tool nhận lời gọi rồi từ chối nội dung. */
export type InvalidInputDetail = "missing" | "unexpected" | "wrong_type" | "rejected";

/**
 * Có hook chạy lệnh thay cho Claude rồi trả kết quả bằng đường "từ chối lệnh", nên lệnh chạy xanh cũng bị ghi là lỗi. Câu đánh dấu là chữ
 * của dự án người dùng, nên khai trên máy họ, không nằm trong mã nguồn.
 */
export interface HookRunRule {
  /** Chữ hook in để nói "tôi đã chạy lệnh này". */
  readonly marker: string;
  readonly passed: readonly string[];
  readonly failed: readonly string[];
}

/**
 * `passed`, `failed`: hook đã chạy lệnh. `unclear`: hook đã chạy nhưng không thấy từ đạt hay hỏng. `blocked`: có khai câu đánh dấu mà câu
 * trả về không có nó. `unsorted`: chưa khai câu đánh dấu nào nên không biết là gì.
 */
export type HookOutcome = "passed" | "failed" | "unclear" | "blocked" | "unsorted";

export interface Refusal {
  readonly reason: RefusalReason;
  readonly detail: InvalidInputDetail | null;
  /** Chữ thô sau phần mở đầu của Claude Code, **không cắt**: hook chạy lệnh hộ thì lỗi hay nằm ở cuối. Chỉ ở bộ nhớ. */
  readonly text: string;
}

const HEAD_CHARS = 4_000;
/** Bản 2.1.358 ghi `PreToolUse:Bash hook error: [<lệnh của hook>]: <chữ của hook>`. */
const HOOK_PREFIX = /^PreToolUse:\S{1,80} hook error: (?:\[(?:[^[\]]|\[(?:[^[\]]|\[[^[\]]*\])*\])*\]: ?)?/;
const HOOK_WORDS = /^[^\n]{0,80}\b(?:PreToolUse|PermissionRequest)\b|^[^\n]{0,80}\b(?:blocked|denied|stopped) by [^\n]{0,60}\bhook\b/i;
const CANCELLED = /parallel tool call|sibling tool call|tool execution discarded|interrupted by user/i;
const USER_REFUSED = /user (?:doesn't|does not) want to (?:proceed|take)|tool use was rejected|user rejected/i;
const INVALID_INPUT = /^InputValidationError\b/;
const PERMISSION = /requires? approval|haven't granted|permission (?:to use|for)\b|has been denied|\bdenied by\b|\bauto mode\b|was blocked\b/i;

/** Gọi khi output không có "Exit code N". */
export function refusalOf(output: string): Refusal {
  // Chỉ nhận dạng trên phần đầu.
  const head = output.slice(0, HEAD_CHARS);
  const opening = /^\s*(?:Error:\s*)?(<tool_use_error>\s*(?:Error:\s*)?)?/.exec(head);
  const start = opening?.[0].length ?? 0;
  const tagged = opening?.[1] !== undefined;
  const body = head.slice(start);
  const of = (reason: RefusalReason, detail: InvalidInputDetail | null = null, skip = 0): Refusal => ({ reason, detail, text: output.slice(start + skip) });
  const prefix = HOOK_PREFIX.exec(body)?.[0];
  if (prefix !== undefined) return of("hook", null, prefix.length);
  if (HOOK_WORDS.test(body)) return of("hook");
  // Chỉ nhìn dòng đầu: câu của Claude Code đứng ở đó, phần sau có thể chép lại lệnh.
  const first = body.split("\n", 1)[0] ?? "";
  if (USER_REFUSED.test(first)) return of("user_refused");
  if (CANCELLED.test(first)) return of("cancelled");
  if (INVALID_INPUT.test(first)) return of("invalid_input", inputDetail(body));
  if (PERMISSION.test(first)) return of("permission");
  return tagged ? of("invalid_input", "rejected") : of("other");
}

/** Lời người dùng viết khi từ chối một lời gọi: Claude Code ghép nó vào sau câu báo từ chối. `null` khi không viết gì. */
export function refusalWords(output: string): string | null {
  if (refusalOf(output).reason !== "user_refused") return null;
  const said = /\b(?:the user said|user provided the following reason[^:\n]{0,60}|reason for the rejection|feedback):\s*\n?/i.exec(output.slice(0, HEAD_CHARS));
  if (said === null) return null;
  const words = output.slice(said.index + said[0].length);
  const note = words.lastIndexOf("\nNote: The user's next message");
  const text = (note < 0 ? words : words.slice(0, note)).trim().replace(/<\/tool_use_error>$/, "").trim();
  return text === "" ? null : text;
}

function inputDetail(body: string): InvalidInputDetail {
  if (/required parameter [^\n]{1,80} is missing/i.test(body)) return "missing";
  if (/unexpected parameter/i.test(body)) return "unexpected";
  return /type is expected as|expected [^\n]{1,40} but/i.test(body) ? "wrong_type" : "rejected";
}

/** Chữ toàn khổ và nửa khổ, hoa thường, khoảng trắng, mã màu: người dùng chép lại khó giống từng ký tự. */
const plain = (s: string): string => withoutColors(s).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const LINES_SCANNED = 3;

/** Vài dòng có chữ đầu tiên. Không tách cả output: có thể dài hàng MB. */
export const firstLines = (text: string): readonly string[] => text.slice(0, HEAD_CHARS).split("\n").filter((l) => l.trim() !== "").slice(0, LINES_SCANNED);

/**
 * Vị trí của từ báo kết quả, `Infinity` khi không có. Giữa câu đánh dấu và kết quả thường có tên lệnh, nên từ bằng chữ Latinh không dấu phải
 * đứng riêng: `ok` không nằm trong `token-check`. Dấu gạch dính liền ở hai đầu cả từ (`---failed---`) thì vẫn là đứng riêng.
 */
function wordAt(text: string, word: string): number {
  const [before, after] = ["(?<![a-z0-9]|[a-z0-9][_-])", "(?![a-z0-9]|[_-][a-z0-9])"];
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const at = text.search(new RegExp(`${/^[a-z0-9]/.test(word) ? before : ""}${escaped}${/[a-z0-9]$/.test(word) ? after : ""}`));
  return at < 0 ? Number.POSITIVE_INFINITY : at;
}

export interface HookResult {
  readonly outcome: HookOutcome;
  /** Dòng có câu đánh dấu, hoặc dòng đầu khi không có; chữ thô. */
  readonly line: string;
  /** Phần sau dòng đó: output của lệnh khi hook chạy hộ. */
  readonly rest: string;
}

/** Câu đánh dấu phải ở mấy dòng đầu; từ đạt hay hỏng tính trên chính dòng đó, sau câu đánh dấu, từ nào đứng trước thì thắng. */
export function hookResultOf(text: string, rules: readonly HookRunRule[]): HookResult {
  const lines = firstLines(text);
  const of = (outcome: HookOutcome, line = lines[0] ?? ""): HookResult => ({ outcome, line, rest: text.slice(text.indexOf(line) + line.length) });
  if (rules.length === 0) return of("unsorted");
  for (const rule of rules) {
    const marker = plain(rule.marker);
    if (marker === "") continue;
    const raw = lines.find((l) => plain(l).includes(marker));
    if (raw === undefined) continue;
    const line = plain(raw);
    const after = line.slice(line.indexOf(marker) + marker.length);
    const at = (words: readonly string[]): number => Math.min(...words.map(plain).filter((w) => w !== "").map((w) => wordAt(after, w)));
    const [passed, failed] = [at(rule.passed), at(rule.failed)];
    if (passed === failed) return of("unclear", raw);
    return of(passed < failed ? "passed" : "failed", raw);
  }
  return of("blocked");
}
