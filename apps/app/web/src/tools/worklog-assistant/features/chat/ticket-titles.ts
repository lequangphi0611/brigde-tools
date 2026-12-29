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
}

export function savedTicketKeys(entries: ReadonlyArray<{ readonly logTicket: string | null }>): string[] {
  return [...new Set(entries.flatMap((e) => (e.logTicket === null ? [] : [e.logTicket])))];
}

/** `null` = chỉ hiện mã. */
export function titleOf(s: TitlesSnapshot, key: string): TitleState | null {
  return s.results.get(key) ?? (s.loading.has(key) ? { status: "loading" } : null);
}

export const uncheckedKeys = (s: TitlesSnapshot, keys: readonly string[]): string[] => keys.filter((k) => s.results.get(k)?.status === "unchecked");

/** `ok`, `not_found`, `forbidden` là đã có kết quả; chỉ `unchecked` và chưa hỏi là còn phải hỏi. */
const settled = (r: TitleResult | undefined): boolean => r !== undefined && r.status !== "unchecked";

export function createTitleLoader(fetchTitles: (keys: readonly string[], signal: AbortSignal) => Promise<TicketTitlesOutcome>) {
  let snapshot: TitlesSnapshot = { results: new Map(), loading: new Set(), needsReentry: false };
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
      queue = queue.slice(group.length);
      const results = new Map(snapshot.results);
      const giveUp = (keys: readonly string[]) => keys.forEach((k) => results.set(k, { status: "unchecked" }));
      let needsReentry = false;
      if (outcome.kind === "ok") {
        for (const t of outcome.tickets) results.set(t.key, t.status === "ok" ? { status: "ok", summary: t.summary } : { status: t.status });
        if (outcome.stopped) giveUp(queue);
        if (outcome.stopped) queue = [];
      } else if (outcome.kind === "failed") {
        giveUp([...group, ...queue]);
        queue = [];
      } else {
        for (const k of [...group, ...queue]) results.delete(k);
        queue = [];
        needsReentry = outcome.reason === "needs_reentry";
      }
      publish({ results, loading: loadingOf(), needsReentry });
    }
  };

  const cancel = () => {
    abort.abort();
    abort = new AbortController();
    queue = [];
    running = null;
    publish({ loading: new Set(), needsReentry: false });
  };
  const ask = (keys: readonly string[]): Promise<void> => {
    const todo = [...new Set(keys)].filter((k) => !settled(snapshot.results.get(k)) && !queue.includes(k));
    if (todo.length > 0) {
      queue = [...queue, ...todo];
      publish({ loading: loadingOf() });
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
      queue = queue.filter((k) => !results.has(k) || !fresh.some((t) => t.key === k));
      publish({ results });
    },
    /** Đổi người, kết nối hay loại Jira. */
    reset() {
      cancel();
      publish({ results: new Map() });
    },
  };
}
