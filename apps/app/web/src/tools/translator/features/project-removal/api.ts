import { previewOf, removeResultOf, type RemovalPreview, type RemoveResult } from "./project-removal-logic.ts";

/**
 * Xem trước gỡ board (120a D-8). Khoá có `openId` riêng cho mỗi lần mở hộp: query tắt, `gcTime: 0`, tải khi mở và khi "Thử lại", nên hộp
 * chỉ tin bản tải sau khi mở (như preview 096); luồng đẩy không tải lại query tắt.
 */
export const removalPreviewQueryKey = (seq: number, openId: string) => ["translator", "project-removal", seq, openId] as const;

async function jsonOf(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

/** `GET /api/projects/:seq/removal`. Không ném: mạng hỏng hay hình lạ → `error`. */
export async function fetchRemovalPreview(seq: number, signal?: AbortSignal): Promise<RemovalPreview> {
  try {
    const res = await fetch(`/api/projects/${seq}/removal`, { headers: { accept: "application/json" }, ...(signal ? { signal } : {}) });
    return previewOf(res.status, await jsonOf(res));
  } catch {
    return previewOf(null, undefined);
  }
}

/** `DELETE /api/projects/:seq` (thân `{}`, D-8). Không ném: mạng hỏng hay hình lạ → `unknown`. */
export async function deleteProject(seq: number): Promise<RemoveResult> {
  try {
    const res = await fetch(`/api/projects/${seq}`, {
      method: "DELETE",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: "{}",
    });
    return removeResultOf(res.status, await jsonOf(res));
  } catch {
    return removeResultOf(null, undefined);
  }
}
