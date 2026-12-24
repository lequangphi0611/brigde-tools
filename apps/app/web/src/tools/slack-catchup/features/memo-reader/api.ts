import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import type { Memo } from "../../shared/memo.ts";
import { parseMemoList, parseMemoRead, type MemoRead } from "./memo-reader-logic.ts";

/** Khoá có username ở cuối: đổi tài khoản không thấy memo của người trước. */
export const memoListQueryKey = ["slack-catchup", "memos"] as const;
export const memoQueryKey = ["slack-catchup", "memo"] as const;

const BASE = "/api/slack-catchup/memos";
/** Quá hạn này coi như chưa xoá được; thử lại mà memo đã mất thì server trả 404, tính là xong. */
const DELETE_TIMEOUT_MS = 30_000;

/** Sai dạng thì `parse…` ném, `getJson` trả `error`. */
export const fetchMemos = (signal: AbortSignal): Promise<FetchResult<readonly Memo[]>> => getJson(BASE, signal, parseMemoList);

export const fetchMemo = (id: string, signal: AbortSignal): Promise<FetchResult<MemoRead>> => getJson(`${BASE}/${encodeURIComponent(id)}`, signal, parseMemoRead);

export type DeleteOutcome = "gone" | "running" | "failed";

/** `gone`: xoá xong, hoặc memo đã không còn từ trước. Không ném. */
export async function deleteMemo(id: number): Promise<DeleteOutcome> {
  try {
    const res = await fetch(`${BASE}/${id}`, {
      method: "DELETE",
      headers: { accept: "application/json", "content-type": "application/json" },
      signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
    });
    if (res.ok || res.status === 404) return "gone";
    return res.status === 409 ? "running" : "failed";
  } catch {
    return "failed";
  }
}
