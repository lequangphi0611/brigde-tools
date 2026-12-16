import type { ProjectAudienceOf } from "../domain/project-removal.ts";

/**
 * Port đọc (120a, D-6, ADR-0056 QĐ 5): người xem của board, từ Identity & Access. Tracking không import Identity; adapter ở
 * composition root (thật và fake dùng chung) đọc hàng quyền board (tool `translator`) của tài khoản vai trò `member` (kể cả đang
 * khoá), link mời còn hiệu lực có board trong quyền mẫu `translator`, và tên đăng nhập theo id. Đồng bộ.
 */
export interface ProjectAudience {
  /** Người xem của từng project đã cho; project không có ai thì có thể vắng trong map (coi như không ai). */
  audienceOf(projectIds: readonly string[]): Map<string, ProjectAudienceOf>;
  /** Tên đăng nhập theo id tài khoản; tài khoản không còn thì vắng trong map. */
  usernamesOf(userIds: readonly number[]): Map<number, string>;
}

/** Không ai được xem (project vắng trong kết quả `audienceOf`). */
export const NO_AUDIENCE: ProjectAudienceOf = { memberIds: [], activeInviteCount: 0 };
