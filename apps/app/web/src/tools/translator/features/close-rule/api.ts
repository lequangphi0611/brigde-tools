import { inspectResultOf, saveResultOf, type CloseRuleInspect, type CloseRuleSaveResult } from "./close-rule-logic.ts";

/**
 * Kiểm quy tắc đóng cho hộp sửa (120b UI-3). Khoá có `openId` riêng cho mỗi lần mở hộp: query tắt, `gcTime: 0`, tải khi mở và khi
 * "Thử lại", nên hộp chỉ tin bản tải sau khi mở (như xem trước gỡ của 120a); luồng đẩy và focus cửa sổ không tải lại query tắt.
 */
export const closeRuleInspectQueryKey = (seq: number, openId: string) => ["translator", "close-rule", seq, openId] as const;

/** Kiểm có thể chờ `gh` phía server (tới 60 giây, có thử lại) nên timeout phía web dài hơn (như tải issue ở Backlog). */
export const CLOSE_RULE_INSPECT_TIMEOUT_MS = 135_000;

async function jsonOf(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

/**
 * `POST /api/projects/:seq/close-rule/inspect` với thân `{}` + JSON (router không cho `POST` thiếu thân, ADR-0044). Huỷ theo `signal`
 * của query (đóng hộp lúc đang tải) hoặc khi quá thời gian chờ. Không ném: mạng hỏng hay hình lạ → `error unknown`.
 */
export async function fetchCloseRuleInspect(seq: number, signal?: AbortSignal): Promise<CloseRuleInspect> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CLOSE_RULE_INSPECT_TIMEOUT_MS);
  const onAbort = (): void => abort.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(`/api/projects/${seq}/close-rule/inspect`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: "{}",
      signal: abort.signal,
    });
    return inspectResultOf(res.status, await jsonOf(res));
  } catch {
    return inspectResultOf(null, undefined);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** `PUT /api/projects/:seq/close-rule`. Không ném: mạng hỏng hay hình lạ → `unknown`. */
export async function putCloseRule(seq: number, rule: { readonly statusField: string | null; readonly closedStatuses: readonly string[] }): Promise<CloseRuleSaveResult> {
  try {
    const res = await fetch(`/api/projects/${seq}/close-rule`, {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(rule),
    });
    return saveResultOf(res.status, await jsonOf(res));
  } catch {
    return saveResultOf(null, undefined);
  }
}
