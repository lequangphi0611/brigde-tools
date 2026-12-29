import { fold, isVietnameseSyllable } from "./known-words.ts";
import { PRIVATE_NAME, labelsWith, type LabelPattern } from "./labels.ts";

interface Term {
  readonly pattern: RegExp;
  /** So trên chữ đã bỏ dấu. */
  readonly folded: boolean;
  readonly label: string;
}

const escaped = (c: string): string => c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
/** Viết thường mà giữ nguyên số ký tự: `İ` thành hai ký tự thì vị trí lệch. */
const lowered = (s: string): string => Array.from({ length: s.length }, (_, i) => (s[i] as string).toLowerCase()[0] ?? "").join("");
const LATIN_LETTER = /[\p{Script=Latin}\p{N}]/u;

/** Chữ hoa giữa từ và dấu phân cách đều là chỗ có thể gõ cách ra: `AcmeShop`, `acme-shop`, `acme shop`. */
const partsOf = (term: string): readonly string[] =>
  term
    .normalize("NFKC")
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2")
    .split(/[\s_.\-/\\]+/)
    .filter((p) => p !== "");

/** Một chữ cái thì che nát mọi câu; một chữ Hán thì đã có thể là một họ. */
const usable = (plain: string): boolean => [...plain].length >= 2 || /^\p{Script=Han}$/u.test(plain);
/** Từ admin khai có che được gì không: chỉ có dấu câu hay một chữ cái thì không. */
export const isMaskable = (term: string): boolean => usable(partsOf(term).join(""));

/**
 * Từ phải che ở mọi câu (212 AC-3): từ admin khai, tên dự án, tên người dùng máy, tên repo, tên nhánh, và bí danh cho tên agent, script.
 * Chữ thô, chỉ ở bộ nhớ.
 */
export class PrivateTerms {
  private readonly terms = new Map<string, Term>();

  /** Admin khai: khớp cả khi khác hoa thường, bỏ dấu, dính liền hay cách bằng gạch. */
  declare(term: string): void {
    this.put(term, true, PRIVATE_NAME);
  }

  /**
   * Tool tự biết (tên thư mục, repo…). Tên trùng một âm tiết tiếng Việt thì phải giống cả dấu, không thì tài khoản máy tên `minh` che mọi chữ
   * "mình".
   */
  discover(term: string, label: string = PRIVATE_NAME): void {
    this.put(term, !partsOf(term).every(isVietnameseSyllable), label);
  }

  private put(term: string, folded: boolean, label: string): void {
    const parts = partsOf(term);
    const plain = parts.join("");
    if (!usable(plain)) return;
    const key = `${folded}|${parts.join(" ").toLowerCase()}`;
    if (this.terms.has(key)) return;
    const chars = (p: string): string => [...(folded ? fold(p) : p.toLowerCase())].map(escaped).join("[_.\\-]?");
    const body = parts.map(chars).join("[\\s_.\\-/]*");
    // Từ ngắn thì phải đứng riêng; từ dài thì nằm trong từ khác cũng che cả từ đó.
    const latin = LATIN_LETTER.test(plain);
    const short = latin && (plain.length < 4 || (parts.length === 1 && isVietnameseSyllable(plain)) || parts.every(isVietnameseSyllable));
    const [before, after] = !latin ? ["", ""] : short ? ["(?<![\\p{Script=Latin}\\p{N}])", "(?![\\p{Script=Latin}\\p{N}])"] : ["[\\p{Script=Latin}\\p{N}_]{0,40}", "[\\p{Script=Latin}\\p{N}_]{0,40}"];
    this.terms.set(key, { pattern: new RegExp(`${before}${body}${after}`, "gu"), folded, label });
  }

  /** Nhãn hợp lệ trong câu đã qua `mask`. */
  labels(): LabelPattern {
    return labelsWith([...new Set([...this.terms.values()].map((t) => t.label))].filter((l) => l !== PRIVATE_NAME));
  }

  /** Đầu vào đã qua NFKC và bỏ ký tự vô hình. */
  mask(text: string): string {
    const labels = this.labels();
    let out = text;
    let [folded, lower] = [fold(out), lowered(out)];
    // Từ dài trước, để tên dự án hai chữ không bị cắt bởi tên một chữ.
    for (const t of [...this.terms.values()].sort((a, b) => b.pattern.source.length - a.pattern.source.length)) {
      const found = [...(t.folded ? folded : lower).matchAll(t.pattern)];
      if (found.length === 0) continue;
      // Từ `agent` không được khớp vào trong nhãn `[agent-1]` vừa đặt.
      const taken = [...out.matchAll(labels)].map((m) => [m.index, m.index + m[0].length] as const);
      let [last, next] = [0, ""];
      for (const m of found) {
        const end = m.index + m[0].length;
        if (taken.some(([from, to]) => m.index < to && end > from)) continue;
        next += `${out.slice(last, m.index)}${t.label}`;
        last = end;
      }
      if (last === 0) continue;
      out = next + out.slice(last);
      [folded, lower] = [fold(out), lowered(out)];
    }
    return out;
  }
}
