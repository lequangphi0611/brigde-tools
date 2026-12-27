import type { ContentDto } from "./api.ts";
import type { ViewMode } from "./view-mode.ts";

const isBlank = (s: string): boolean => s.trim() === "";

/** Mặc định của chế độ "vi": mở bản gốc khi chưa có bản Việt và nội dung không rỗng. */
export const defaultJaOpen = (c: ContentDto): boolean => c.translation === null && !isBlank(c.source);

/** Câu hiện thay cho nội dung rỗng. */
export const contentEmptyText = (kind: ContentDto["kind"]): string => (kind === "body" ? "Không có mô tả." : "Không có nội dung.");

export interface BlockLayout {
  /** Nội dung gốc rỗng (chỉ khoảng trắng). */
  readonly empty: boolean;
  readonly viMode: boolean;
  /** Cột Nhật đang hiện: luôn hiện ở "song song"; ở "vi" theo `jaOpen`, nội dung rỗng thì đóng. */
  readonly open: boolean;
  /** Bản dịch cũ (nội dung gốc đã sửa sau lần dịch). */
  readonly stale: boolean;
}

export function blockLayout(content: ContentDto, mode: ViewMode, jaOpen: boolean): BlockLayout {
  const empty = isBlank(content.source);
  const viMode = mode === "vi";
  return { empty, viMode, open: !viMode || (jaOpen && !empty), stale: !empty && content.translation?.stale === true };
}

/**
 * Khối tiêu đề chỉ lặp lại đầu trang (đã có cả hai thứ tiếng) khi dịch xong và không còn việc dịch nào (192). Đang dịch, lỗi, bản cũ: khối
 * còn là chỗ báo trạng thái nên vẫn hiện.
 */
export const repeatsHeader = (c: ContentDto): boolean => c.kind === "title" && c.translation !== null && !c.translation.stale && c.job === null;
