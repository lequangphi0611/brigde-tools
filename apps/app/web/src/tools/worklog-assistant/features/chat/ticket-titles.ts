import type { TicketTitlesOutcome } from "./api.ts";

/**
 * Tiêu đề ticket của bảng nháp (201): giữ kết quả trong lúc trang mở, hỏi theo nhóm nhỏ tuần tự để tiêu đề hiện dần. Đọc Jira nên
 * không phải query TanStack: chỉ hỏi khi nơi dùng gọi `ask` (mở ngày, nháp vừa lưu) hay `retry` (bấm "Đọc lại").
 */
export const TITLE_GROUP = 5;

export type TitleResult = { readonly status: "ok"; readonly summary: string | null } | { readonly status: "not_found" | "forbidden" | "unchecked" };
export type TitleState = TitleResult | { readonly status: "loading" };

export interface TitlesSnapshot {
  readonly results: ReadonlyMap<string, TitleResult>;
  readonly loading: ReadonlySet<string>;
  /** Vừa bị Jira từ chối token: khối "Đã log" đang hiện dữ liệu thì đọc lại để thông báo hiện ra. */
  readonly needsReentry: boolean;
  /** Lần hỏi vừa rồi bị chặn (chưa dùng được kết nối): khoá còn thiếu sẽ không có kết quả. */
  readonly blocked: boolean;
}

/** Tiêu đề có kana thì khai `lang="ja"` để trình duyệt chọn font và ngắt dòng theo tiếng Nhật (201). */
export const titleLang = (summary: string): "ja" | undefined => (/[\u3040-\u30ff]/.test(summary) ? "ja" : undefined);

export function savedTicketKeys(entries: ReadonlyArray<{ readonly logTicket: string | null }>): string[] {
  return [...new Set(entries.flatMap((e) => (e.logTicket === null ? [] : [e.logTicket])))];
}

/** `null` = chỉ hiện mã. */
export function titleOf(s: TitlesSnapshot, key: string): TitleState | null {
  return s.results.get(key) ?? (s.loading.has(key) ? { status: "loading" } : null);
}

export const uncheckedKeys = (s: TitlesSnapshot, keys: readonly string[]): string[] => keys.filter((k) => s.results.get(k)?.status === "unchecked");

/** Không còn gì sắp tới cho `keys`: đủ kết quả, hay bị chặn và không còn gì đang đọc (205). */
export const titlesSettled = (s: TitlesSnapshot, keys: readonly string[]): boolean => keys.every((k) => s.results.has(k)) || (s.blocked && s.loading.size === 0);

/** `ok`, `not_found`, `forbidden` là đã có kết quả; chỉ `unchecked` và chưa hỏi là còn phải hỏi. */
const settled = (r: TitleResult | undefined): boolean => r !== undefined && r.status !== "unchecked";

export function createTitleLoader(fetchTitles: (keys: readonly string[], signal: AbortSignal) => Promise<TicketTitlesOutcome>) {
  let snapshot: TitlesSnapshot = { results: new Map(), loading: new Set(), needsReentry: false, blocked: false };
  let queue: string[] = [];
  let running: Promise<void> | null = null;
  let abort = new AbortController();
  const listeners = new Set<() => void>();
  const publish = (next: Partial<TitlesSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    for (const l of listeners) l();
  };
  const loadingOf = (): Set<string> => new Set(queue);

  const run = async (signal: AbortSignal): Promise<void> => {
    while (queue.length > 0) {
      const group = queue.slice(0, TITLE_GROUP);
      let outcome: TicketTitlesOutcome;
      try {
        outcome = await fetchTitles(group, signal);
      } catch {
        outcome = { kind: "failed" };
      }
      if (signal.aborted) return;
      // Bỏ theo khoá: `seed` có thể đã rút khoá của nhóm này khỏi hàng trong lúc hỏi.
      queue = queue.filter((k) => !group.includes(k));
      const results = new Map(snapshot.results);
      // Tiêu đề đã có (seed) không bị một lần đọc hỏng đè mất.
      const known = (k: string): boolean => results.get(k)?.status === "ok";
      const giveUp = (keys: readonly string[]) => keys.forEach((k) => known(k) || results.set(k, { status: "unchecked" }));
      let needsReentry = false;
      let blocked = false;
      if (outcome.kind === "ok") {
        for (const t of outcome.tickets) {
          if (t.status === "ok") results.set(t.key, { status: "ok", summary: t.summary });
          else if (!known(t.key)) results.set(t.key, { status: t.status });
        }
        if (outcome.stopped) giveUp(queue);
        if (outcome.stopped) queue = [];
      } else if (outcome.kind === "failed") {
        giveUp([...group, ...queue]);
        queue = [];
      } else {
        for (const k of [...group, ...queue]) if (!known(k)) results.delete(k);
        queue = [];
        needsReentry = outcome.reason === "needs_reentry";
        blocked = true;
      }
      publish({ results, loading: loadingOf(), needsReentry, blocked });
    }
  };

  const cancel = () => {
    abort.abort();
    abort = new AbortController();
    queue = [];
    running = null;
    publish({ loading: new Set(), needsReentry: false, blocked: false });
  };
  const ask = (keys: readonly string[]): Promise<void> => {
    const todo = [...new Set(keys)].filter((k) => !settled(snapshot.results.get(k)) && !queue.includes(k));
    if (todo.length > 0) {
      queue = [...queue, ...todo];
      publish({ loading: loadingOf(), blocked: false });
      if (running === null) {
        const started = run(abort.signal).finally(() => {
          if (running === started) running = null;
        });
        running = started;
      }
    }
    return running ?? Promise.resolve();
  };

  return {
    get: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    ask,
    cancel,
    /** "Đọc lại": mọi ticket chưa có tiêu đề của `keys`, kể cả `not_found`, `forbidden`. */
    retry(keys: readonly string[]): Promise<void> {
      cancel();
      const results = new Map(snapshot.results);
      for (const k of keys) if (results.get(k)?.status !== "ok") results.delete(k);
      publish({ results });
      return ask(keys);
    },
    /** Tiêu đề đã có sẵn từ khối "Đã log" hay hộp log: khỏi hỏi. */
    seed(titles: ReadonlyArray<{ readonly key: string; readonly summary: string | null }>) {
      const fresh = titles.filter((t) => t.summary !== null && snapshot.results.get(t.key)?.status !== "ok");
      if (fresh.length === 0) return;
      const results = new Map(snapshot.results);
      for (const t of fresh) results.set(t.key, { status: "ok", summary: t.summary });
      queue = queue.filter((k) => !fresh.some((t) => t.key === k));
      publish({ results, loading: loadingOf() });
    },
    /** Đổi người, kết nối hay loại Jira. */
    reset() {
      cancel();
      publish({ results: new Map() });
    },
  };
}
