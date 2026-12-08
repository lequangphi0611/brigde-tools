import type { QueryClient } from "@tanstack/react-query";

/** Kết quả `PUT /api/viewing-project`. `not_found` = 404 `project_not_found`; mọi lỗi khác (mạng, 5xx, 400…) là `error`. */
export type SelectResult = "ok" | "not_found" | "error";

/** `PUT /api/viewing-project` (048). Không bao giờ ném. */
export async function putViewingProject(seq: number): Promise<SelectResult> {
  try {
    const res = await fetch("/api/viewing-project", {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ project: seq }),
    });
    if (res.ok) return "ok";
    if (res.status === 404) return "not_found";
    return "error";
  } catch {
    return "error";
  }
}

/** Query key của `GET /api/viewing-project`: ô sidebar, màn `/projects`, add-project và link chuyển project cùng dùng. */
export const viewingProjectQueryKey = ["translator", "viewing-project"] as const;

/**
 * Tiền tố query key của các màn theo project đang xem (Inbox, Backlog). Khai báo lại ở đây (không import feature) vì
 * `shared/` không được import `features/`; `api.ts` của hai feature dùng cùng chuỗi.
 */
export const viewingProjectQueryKeys = [
  ["translator", "issue-list"],
  ["translator", "backlog"],
] as const;

/**
 * Sau khi đổi project đang xem: huỷ lần làm mới đang bay (có thể mang dữ liệu project cũ, tránh nháy về project cũ) rồi
 * đánh dấu cũ để tải lại. Trả promise chờ tải lại xong.
 */
export async function refreshViewingProjectData(client: QueryClient): Promise<void> {
  await Promise.all(viewingProjectQueryKeys.map((queryKey) => client.cancelQueries({ queryKey })));
  // Màn kia (không active) còn cache của project cũ: bỏ hẳn để khi chuyển màn không thoáng hiện dữ liệu cũ.
  for (const queryKey of viewingProjectQueryKeys) client.removeQueries({ queryKey, type: "inactive" });
  await Promise.all(viewingProjectQueryKeys.map((queryKey) => client.invalidateQueries({ queryKey })));
}

/**
 * Link chuyển project (`?project=<seq>` trên `/` và `/backlog`, D-6) trong `beforeLoad`:
 * `switched` (200 hoặc lỗi khác, fail open) → caller bỏ `project` khỏi URL; `not_found` → ở lại để hiện trang không tìm thấy.
 * Khi đã đổi, bỏ cache danh sách để không hiện thoáng dữ liệu project cũ.
 */
export async function applyProjectLink(client: QueryClient, seq: number): Promise<"switched" | "not_found"> {
  const result = await putViewingProject(seq);
  if (result === "not_found") return "not_found";
  if (result === "ok") {
    await Promise.all(viewingProjectQueryKeys.map((queryKey) => client.cancelQueries({ queryKey })));
    for (const queryKey of viewingProjectQueryKeys) client.removeQueries({ queryKey });
    await client.invalidateQueries({ queryKey: viewingProjectQueryKey, exact: true });
  }
  return "switched";
}
