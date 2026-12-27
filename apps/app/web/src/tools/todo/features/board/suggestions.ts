import type { BoardDto } from "./api.ts";
import { boardTree } from "./board-tree.ts";

/**
 * Quy tắc "Gợi ý cho hôm nay" (151a). Thuần: "hôm nay" là ngày của server, không đọc đồng hồ. Quy tắc chỉ thấy ứng viên chung; riêng
 * `taskCandidates` biết việc gõ tay (151b thêm nguồn issue cạnh nó).
 */

/** Tham chiếu tới một thứ có thể đưa vào Hôm nay; `id` là số hay chuỗi, không ép kiểu. */
export interface SuggestionRef {
  readonly kind: string;
  readonly id: number | string;
}

export const refKey = ({ kind, id }: SuggestionRef): string => `${kind}:${id}`;

export interface Candidate {
  readonly ref: SuggestionRef;
  readonly title: string;
  readonly topic: { readonly name: string; readonly color: number };
  /** Kể cả lần tick đang gửi. */
  readonly done: boolean;
  /** `YYYY-MM-DD` giờ VN. */
  readonly due: string | null;
  readonly important: boolean;
  /** Mốc UTC; `null` khi không quan trọng, hay vừa đánh dấu mà chưa đọc lại bảng. */
  readonly importantAt: string | null;
  readonly parent: SuggestionRef | null;
}

export type SuggestionGroup = "soon" | "important";

export type Suggestions = Readonly<Record<SuggestionGroup, readonly Candidate[]>>;

/** Hạn không muộn hơn hôm nay cộng chừng này ngày là "Sắp tới hạn". */
const SOON_DAYS = 3;
const DAY_MS = 86_400_000;
/** Giờ VN: UTC+7, không đổi giờ mùa hè. */
const VN_OFFSET_MS = 7 * 3_600_000;

const addDays = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Số ngày VN từ lúc đánh dấu tới `day`; chưa biết mốc thì coi là hôm nay. */
export function daysSinceMarked(day: string, importantAt: string | null): number {
  if (importantAt === null) return 0;
  const marked = new Date(Date.parse(importantAt) + VN_OFFSET_MS).toISOString().slice(0, 10);
  return Math.max(0, Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${marked}T00:00:00Z`)) / DAY_MS));
}

const groupOf = (candidate: Candidate, soonUntil: string): SuggestionGroup | null => {
  if (candidate.done) return null;
  if (candidate.due !== null) return candidate.due <= soonUntil ? "soon" : null;
  return candidate.important ? "important" : null;
};

/** Chưa biết mốc thì đứng cuối. */
const markedOrder = ({ importantAt }: Candidate): string => importantAt ?? "\uffff";
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Thứ đã được lấy nên không gợi ý: mục Hôm nay, việc hôm trước, và mục của Kế hoạch ngày mai (194). */
export const takenRefs = ({ today, plan }: BoardDto): readonly SuggestionRef[] => [...today.items, ...(today.previous?.items ?? []), ...plan.items];

/**
 * Hai nhóm gợi ý, đủ mọi việc đủ điều kiện. `candidates` theo thứ tự bảng; `taken`: xem `takenRefs`. Việc gốc nhường
 * khi trong nhánh dưới nó còn việc chưa xong đủ điều kiện hoặc đã được lấy.
 */
export function suggest(day: string, candidates: readonly Candidate[], taken: readonly SuggestionRef[]): Suggestions {
  const soonUntil = addDays(day, SOON_DAYS);
  const takenKeys = new Set(taken.map(refKey));
  const byKey = new Map(candidates.map((c) => [refKey(c.ref), c]));
  const yielding = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.done || (groupOf(candidate, soonUntil) === null && !takenKeys.has(refKey(candidate.ref)))) continue;
    for (let parent = candidate.parent; parent !== null && !yielding.has(refKey(parent)); parent = byKey.get(refKey(parent))?.parent ?? null) {
      yielding.add(refKey(parent));
    }
  }
  const open = candidates.filter((c) => !takenKeys.has(refKey(c.ref)) && !yielding.has(refKey(c.ref)));
  // `sort` ổn định: bằng nhau thì giữ thứ tự bảng.
  return {
    soon: open.filter((c) => groupOf(c, soonUntil) === "soon").sort((a, b) => compare(a.due!, b.due!) || Number(b.important) - Number(a.important)),
    important: open.filter((c) => groupOf(c, soonUntil) === "important").sort((a, b) => compare(markedOrder(a), markedOrder(b))),
  };
}

/** Việc gõ tay của bảng làm ứng viên, theo thứ tự bảng. `intents`: lần tick chưa trả lời. */
export function taskCandidates(board: BoardDto, intents: ReadonlyMap<number, boolean>): Candidate[] {
  const signals = new Map(board.signals.map((s) => [refKey(s.item), s]));
  return boardTree(board).stickies.flatMap((sticky) =>
    sticky.tasks.map((task): Candidate => {
      const ref = { kind: "task", id: task.id };
      const signal = signals.get(refKey(ref));
      return {
        ref,
        title: task.title,
        topic: { name: sticky.name, color: sticky.color },
        done: intents.get(task.id) ?? task.doneAt !== null,
        due: signal?.due ?? null,
        important: signal?.important ?? false,
        importantAt: signal?.importantAt ?? null,
        parent: sticky.from === null ? null : { kind: "task", id: sticky.from.taskId },
      };
    }),
  );
}
