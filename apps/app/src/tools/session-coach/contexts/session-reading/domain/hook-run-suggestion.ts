import type { HookRunRule } from "./tool-refusal.ts";

/**
 * Tìm sẵn câu đánh dấu "hook chạy lệnh hộ" (211 AC-9) để admin chỉ việc xác nhận thay vì tự gõ. **Chữ thô của dự án**: chỉ hiện trên máy
 * của admin, không lưu, không log, không gửi AI, và không bao giờ tự áp dụng.
 */
export interface HookRunSuggestion {
  readonly rule: HookRunRule;
  readonly passed: number;
  readonly failed: number;
  /** Có câu đánh dấu mà không thấy từ báo kết quả nào. */
  readonly unclear: number;
}

const PASSED = ["passed", "pass", "success", "succeeded", "successful", "ok", "green", "成功", "合格", "đạt", "thành công", "xanh", "✅", "✔", "✓"];
const FAILED = ["failed", "failure", "fail", "error", "errors", "red", "失敗", "エラー", "hỏng", "thất bại", "không đạt", "đỏ", "lỗi", "❌", "✖", "✗"];
const MIN_SEEN = 3;
const MIN_CLEAR = 2 / 3;
const MAX_SUGGESTIONS = 5;
/** Chữ đứng trong ngoặc ở đầu dòng, hoặc phần đầu dòng tới dấu hai chấm. */
const MARKERS = [/^\s*([[【［(][^\]】］)\n]{2,60}[\]】］)])/, /^\s*([^\s:：][^:：\n]{2,40}[:：])/];

const lower = (s: string): string => s.normalize("NFKC").toLowerCase();
function wordIn(text: string, words: readonly string[]): { readonly word: string; readonly at: number } | null {
  let best: { readonly word: string; readonly at: number } | null = null;
  for (const word of words) {
    const latin = /^[a-z]+$/.test(word);
    const at = latin ? text.search(new RegExp(`(?<![a-z0-9_-])${word}(?![a-z0-9_-])`)) : text.indexOf(lower(word));
    // Cùng chỗ thì lấy từ dài hơn: "không đạt" thắng "đạt".
    if (at >= 0 && (best === null || at < best.at || (at === best.at && word.length > best.word.length))) best = { word, at };
  }
  return best;
}

/** `texts`: mấy dòng đầu của từng câu hook trả về khi "từ chối" lệnh. */
export function suggestHookRuns(texts: ReadonlyArray<readonly string[]>): readonly HookRunSuggestion[] {
  const seen = new Map<string, { readonly passed: Map<string, number>; readonly failed: Map<string, number>; unclear: number }>();
  const bump = (m: Map<string, number>, k: string): void => void m.set(k, (m.get(k) ?? 0) + 1);
  for (const lines of texts) {
    for (const line of lines) {
      const marker = MARKERS.map((re) => re.exec(line)?.[1]).find((m) => m !== undefined);
      if (marker === undefined) continue;
      let s = seen.get(marker);
      if (s === undefined) seen.set(marker, (s = { passed: new Map(), failed: new Map(), unclear: 0 }));
      const after = lower(line.slice(line.indexOf(marker) + marker.length));
      const [good, bad] = [wordIn(after, PASSED), wordIn(after, FAILED)];
      if (good === null && bad === null) s.unclear++;
      else if (bad === null || (good !== null && good.at < bad.at)) bump(s.passed, (good as { word: string }).word);
      else bump(s.failed, bad.word);
      break;
    }
  }
  const total = (m: ReadonlyMap<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);
  const list = (m: ReadonlyMap<string, number>): readonly string[] => [...m].sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return [...seen]
    .map(([marker, s]) => ({ rule: { marker, passed: list(s.passed), failed: list(s.failed) }, passed: total(s.passed), failed: total(s.failed), unclear: s.unclear }))
    // Hook chặn thật chỉ có một chiều; hook chạy hộ thì có lúc xanh.
    .filter((s) => s.passed > 0 && s.passed + s.failed + s.unclear >= MIN_SEEN && s.passed + s.failed >= MIN_CLEAR * (s.passed + s.failed + s.unclear))
    .sort((a, b) => b.passed + b.failed - (a.passed + a.failed))
    .slice(0, MAX_SUGGESTIONS);
}
