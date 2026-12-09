import type { InvitePreviewDto } from "./api.ts";
import type { CallResult } from "./api.ts";

export type InvitePageState = "loading" | "load-error" | "unavailable" | "signed-in" | "form";

export interface InvitePageInput {
  /** Kết quả tra link (`undefined` = đang tải). */
  readonly preview: CallResult<InvitePreviewDto> | undefined;
  /** Gửi form nhận `invite_unavailable` (link bị dừng/hết hạn lúc đang điền). */
  readonly unavailableOnSubmit: boolean;
  readonly signedInAs: string | null;
}

/** Chọn trạng thái trang theo thứ tự: tải → lỗi tải → không còn hiệu lực → đã đăng nhập → form (059, D-8). */
export function invitePageState({ preview, unavailableOnSubmit, signedInAs }: InvitePageInput): InvitePageState {
  if (preview === undefined) return "loading";
  if (!preview.ok) return preview.code === "invite_unavailable" ? "unavailable" : "load-error";
  if (unavailableOnSubmit) return "unavailable";
  return signedInAs !== null ? "signed-in" : "form";
}

/** Tên tool để hiện: tra từ registry, id lạ → nguyên id. */
export const toolName = (registry: ReadonlyArray<{ readonly id: string; readonly name: string }>, id: string): string => registry.find((t) => t.id === id)?.name ?? id;

/** Một dòng khối quyền: `{tool}: {project 1}, {project 2}`; không có project đang theo dõi hoặc `scope: "none"`: chỉ tên tool. */
export function grantLine(name: string, projects: ReadonlyArray<{ readonly title: string | null; readonly ref: string }> | undefined): string {
  const labels = (projects ?? []).map((p) => p.title ?? p.ref);
  return labels.length === 0 ? name : `${name}: ${labels.join(", ")}`;
}

/** Khi đăng xuất tại trang link mời: chỉ giữ query của chính link (`["invite", token]`) và query phiên (đã đặt anonymous); mọi cache khác thuộc người cũ. */
export const keepOnSignOut = (queryKey: readonly unknown[]): boolean => queryKey[0] === "invite" || (queryKey[0] === "app" && queryKey[1] === "session");
