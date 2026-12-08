import type { Context } from "hono";
import { LOCAL_VIEWER, type ViewerId } from "../shared/viewer.ts";

/**
 * Người xem của request (048, D-1). Trước 029 (chưa có auth): luôn `LOCAL_VIEWER`, bỏ qua mọi header/cookie.
 * 029 chỉ thay thân hàm này bằng người dùng của phiên.
 */
export function currentViewer(_c: Context): ViewerId {
  return LOCAL_VIEWER;
}
