import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { parseLatest, parseMemo, parseStart, type Latest, type Memo, type StartOutcome } from "./memo-run-logic.ts";

/** Khoá có thêm username phía sau: đổi tài khoản không thấy memo của người trước. */
export const memoLatestQueryKey = ["slack-catchup", "memo-latest"] as const;

const BASE = "/api/slack-catchup/memos";
const HEADERS = { accept: "application/json", "content-type": "application/json" };

export async function fetchLatest(signal?: AbortSignal): Promise<FetchResult<Latest>> {
  const result = await getJson(`${BASE}/latest`, signal, parseLatest);
  if (result.kind !== "ok") return result;
  return result.data === null ? { kind: "error" } : { kind: "ok", data: result.data };
}

export interface StartBody {
  readonly channels: readonly { readonly workspaceId: number; readonly channelId: string }[];
  readonly from: string;
  readonly to: string;
  readonly callNames: readonly string[];
}

/** Gửi đúng một lần, không tự thử lại: mỗi lần chạy là tốn tiền. Không ném. */
export async function postMemo(body: StartBody, signal: AbortSignal): Promise<StartOutcome> {
  try {
    const res = await fetch(BASE, { method: "POST", headers: HEADERS, body: JSON.stringify(body), signal });
    return parseStart(res.status, await res.json());
  } catch {
    return { kind: "failed" };
  }
}

export type CancelOutcome = { readonly kind: "cancelled"; readonly memo: Memo } | { readonly kind: "gone" | "failed" };

/** `gone`: memo không còn đang chạy (đã xong, đã xoá). */
export async function postCancel(id: number): Promise<CancelOutcome> {
  try {
    const res = await fetch(`${BASE}/${id}/cancel`, { method: "POST", headers: HEADERS, body: "{}" });
    if (res.status === 404 || res.status === 409) return { kind: "gone" };
    const memo = res.status === 200 ? parseMemo(((await res.json()) as { memo?: unknown }).memo) : null;
    return memo === null ? { kind: "failed" } : { kind: "cancelled", memo };
  } catch {
    return { kind: "failed" };
  }
}
