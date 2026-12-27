/** Chờ quá mức này mới báo "Đang tải trang…" (199 AC-3): chuyển nhanh thì không nháy. */
export const PAGE_LOADING_DELAY_MS = 400;

export const PAGE_LOADING_TEXT = "Đang tải trang…";

/** Router đang chờ để vào một địa chỉ trang khác trang đã vào xong. Chỉ đổi search trên cùng trang thì không tính. */
export function isGoingToAnotherPage(status: "pending" | "idle", to: string, resolved: string | undefined): boolean {
  return status === "pending" && resolved !== undefined && to !== resolved;
}
