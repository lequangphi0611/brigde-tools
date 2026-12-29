import { COMPARE_CHARS, type NormalizedPrompt } from "./prompt-text.ts";

/** Ngưỡng tạm (201 D-8), chỉnh sau khi user xem mẫu ở điểm dừng 1. */
export const SIMILARITY = 0.8;
export const MAX_DISTINCT = 3_000;

export interface PromptGroups<T> {
  /** Mỗi nhóm theo thứ tự đưa vào; phần tử đầu là đại diện. */
  readonly groups: ReadonlyArray<readonly T[]>;
  /** Số prompt bị bỏ vì quá `MAX_DISTINCT`. */
  readonly overCap: number;
}

function trigrams(text: string): ReadonlySet<string> {
  const s = ` ${text} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= s.length; i++) out.add(s.slice(i, i + 3));
  return out;
}

interface Group<T> {
  readonly head: NormalizedPrompt;
  readonly size: number;
  readonly items: T[];
}

/** Hai prompt dài chỉ giống phần mở đầu (dán log, dán issue) thì cỡ khác nhau. */
const sameSize = (a: NormalizedPrompt, b: NormalizedPrompt): boolean => (a.length <= COMPARE_CHARS && b.length <= COMPARE_CHARS) || Math.min(a.length, b.length) >= 0.8 * Math.max(a.length, b.length);

/**
 * Gom prompt giống nhau. So với đại diện của nhóm, không nối chuỗi: A giống B, B giống C thì C vẫn phải giống A. Thứ tự vào quyết định đại
 * diện, nên người gọi phải đưa vào theo thứ tự ổn định, mới nhất trước.
 */
export function groupPrompts<T>(items: ReadonlyArray<{ readonly prompt: NormalizedPrompt; readonly item: T }>, maxDistinct: number = MAX_DISTINCT): PromptGroups<T> {
  const keyOf = (p: NormalizedPrompt): string => `${p.negated ? 1 : 0}|${p.length > COMPARE_CHARS ? p.length : 0}|${p.text}`;
  const exact = new Map<string, { prompt: NormalizedPrompt; items: T[] }>();
  let overCap = 0;
  for (const { prompt, item } of items) {
    const key = keyOf(prompt);
    const e = exact.get(key);
    if (e !== undefined) e.items.push(item);
    else if (exact.size < maxDistinct) exact.set(key, { prompt, items: [item] });
    else overCap++;
  }
  const groups: Array<Group<T>> = [];
  const index = new Map<string, number[]>();
  for (const e of exact.values()) {
    const grams = trigrams(e.prompt.text);
    const shared = new Map<number, number>();
    for (const g of grams) for (const at of index.get(g) ?? []) shared.set(at, (shared.get(at) ?? 0) + 1);
    let best: Group<T> | null = null;
    let bestScore = SIMILARITY;
    for (const [at, n] of shared) {
      const group = groups[at] as Group<T>;
      const score = (2 * n) / (grams.size + group.size);
      if (score < bestScore || (score === bestScore && best !== null) || group.head.negated !== e.prompt.negated || !sameSize(group.head, e.prompt)) continue;
      best = group;
      bestScore = score;
    }
    if (best !== null) {
      best.items.push(...e.items);
      continue;
    }
    for (const g of grams) {
      const posting = index.get(g);
      if (posting === undefined) index.set(g, [groups.length]);
      else posting.push(groups.length);
    }
    groups.push({ head: e.prompt, size: grams.size, items: [...e.items] });
  }
  return { groups: groups.map((g) => g.items), overCap };
}
