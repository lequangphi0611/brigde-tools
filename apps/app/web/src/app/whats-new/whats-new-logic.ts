import { WHATS_NEW_COPY } from "./whats-new-copy.ts";

/** Một mục của Đợt phát hành như `GET /api/whats-new` trả (125, D-6). `tool`/`audience`/`kind` giữ dạng chuỗi: giá trị lạ vẫn hiện được (D-3). */
export interface WhatsNewEntryDto {
  readonly tool: string;
  readonly audience: string;
  readonly kind: string;
  readonly text: string;
}

/** Một Đợt phát hành chưa xem của người gọi; server đã lọc và sắp mới nhất trên. */
export interface WhatsNewBatchDto {
  readonly id: string;
  readonly date: string;
  readonly entries: readonly WhatsNewEntryDto[];
}

/** Trần số id của một `PUT /api/whats-new/seen` (125, `WHATS_NEW_SEEN_MAX_IDS`). */
export const WHATS_NEW_SEEN_MAX_IDS = 50;

/** Tool trong registry của shell, chỉ phần cần để dựng nhãn. */
export interface ToolNameLike {
  readonly id: string;
  readonly name: string;
}

/**
 * Máy trạng thái một chiều của modal trong một lần gắn shell (D-2): `idle → open(bản chụp) → closed`.
 * Chỉ lần trả lời đầu tiên của GET quyết định; lỗi giữ `idle` (không mở, D-3); đã `open`/`closed` thì dữ liệu mới không đổi gì.
 */
export type WhatsNewModalState =
  | { readonly kind: "idle" }
  | { readonly kind: "open"; readonly batches: readonly WhatsNewBatchDto[] }
  | { readonly kind: "closed" };

export type WhatsNewModalEvent =
  | { readonly type: "loaded"; readonly batches: readonly WhatsNewBatchDto[] }
  | { readonly type: "failed" }
  | { readonly type: "close" };

export const initialWhatsNewModal: WhatsNewModalState = { kind: "idle" };

export function whatsNewModalReducer(state: WhatsNewModalState, event: WhatsNewModalEvent): WhatsNewModalState {
  switch (state.kind) {
    case "idle":
      if (event.type === "loaded") return event.batches.length > 0 ? { kind: "open", batches: event.batches } : { kind: "closed" };
      return state;
    case "open":
      return event.type === "close" ? { kind: "closed" } : state;
    case "closed":
      return state;
  }
}

/** `YYYY-MM-DD` → `dd/MM/yyyy`, dựng thẳng từ chuỗi (không đổi múi giờ, D-5). Sai dạng → giữ nguyên chuỗi. */
export function formatBatchDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : date;
}

/** Nhãn tool của một mục (D-5): `app` → "Chung"; id có trong registry → tên tool; id lạ → chính id. */
export function toolLabel(tool: string, tools: readonly ToolNameLike[]): string {
  if (tool === "app") return WHATS_NEW_COPY.appTool;
  return tools.find((t) => t.id === tool)?.name ?? tool;
}

export interface WhatsNewItemView {
  readonly tool: string;
  readonly audience: string;
  readonly kind: string;
  readonly toolLabel: string;
  /** Mục `audience: "admin"` có thêm nhãn "Chỉ admin". */
  readonly adminOnly: boolean;
  readonly text: string;
}

export interface WhatsNewBatchView {
  readonly id: string;
  /** Chuỗi gốc `YYYY-MM-DD` (thuộc tính `data-date`). */
  readonly date: string;
  readonly dateLabel: string;
  readonly items: readonly WhatsNewItemView[];
}

/** Nhóm theo đợt, giữ nguyên thứ tự đợt và mục như đầu vào (server đã sắp, web không sắp lại). */
export function whatsNewView(batches: readonly WhatsNewBatchDto[], tools: readonly ToolNameLike[]): WhatsNewBatchView[] {
  return batches.map((b) => ({
    id: b.id,
    date: b.date,
    dateLabel: formatBatchDate(b.date),
    items: b.entries.map((e) => ({
      tool: e.tool,
      audience: e.audience,
      kind: e.kind,
      toolLabel: toolLabel(e.tool, tools),
      adminOnly: e.audience === "admin",
      text: e.text,
    })),
  }));
}

/** Chia id thành các nhóm ≤ `size`, giữ thứ tự (D-4: mỗi `PUT` tối đa 50 id). Rỗng → không nhóm nào. */
export function seenChunks(ids: readonly string[], size: number = WHATS_NEW_SEEN_MAX_IDS): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

/** Id các đợt của bản chụp đang hiện, theo thứ tự hiển thị: đúng thứ gửi trong `PUT` (không bao giờ "đánh dấu tất cả"). */
export function shownBatchIds(batches: readonly WhatsNewBatchDto[]): string[] {
  return batches.map((b) => b.id);
}
