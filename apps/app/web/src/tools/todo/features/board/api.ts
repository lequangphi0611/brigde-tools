import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";

/** DTO khai báo lại từ `/api/todo/*` (khớp `tools/todo/http/todo-api.ts`; web không import server). */
export interface TaskDto {
  readonly id: number;
  readonly stickyId: number;
  readonly title: string;
  readonly clientKey: string;
  readonly createdAt: string;
  readonly doneAt: string | null;
  readonly position: number;
}

export interface TaskRefDto {
  readonly kind: "task";
  readonly id: number;
}

export type BoardLayout = "grid" | "free";

/** Toạ độ (159): góc trên trái của sticky trên bảng tự do, px nguyên. */
export interface Spot {
  readonly x: number;
  readonly y: number;
}

export interface StickySpot extends Spot {
  readonly stickyId: number;
}

/** Đổi kiểu bảng. `free` kèm `spots` là từ lưới sang; không kèm là về chỗ đã xếp. */
export type LayoutCommand = { readonly layout: "grid" } | { readonly layout: "free"; readonly spots?: readonly StickySpot[] };

export interface StickyDto {
  readonly id: number;
  /** `null` ở sticky con (157): tên và màu suy ra từ cây (`board-tree.ts`). */
  readonly name: string | null;
  readonly color: number | null;
  /** Việc gốc của sticky con; `null` = sticky chủ đề. */
  readonly parent: TaskRefDto | null;
  readonly position: number;
  /** Có cả khi bảng đang là lưới; `null` = chưa xếp lần nào. */
  readonly spot: Spot | null;
  /** Tổng việc đã xong còn trên bảng; `tasks` chỉ có tối đa 20 việc xong gần nhất. */
  readonly doneCount: number;
  readonly tasks: readonly TaskDto[];
}

/** Tham chiếu tới một thứ trong Hôm nay (147); tên và trạng thái lấy từ `stickies`. */
export type TodayRefDto = TaskRefDto;

export interface TodayListDto {
  /** `YYYY-MM-DD` giờ VN, theo đồng hồ của server. */
  readonly day: string;
  readonly items: readonly TodayRefDto[];
}

export interface TodayDto extends TodayListDto {
  /** Ngày gần nhất trước đó có chọn việc. */
  readonly previous: TodayListDto | null;
}

/** Tín hiệu ưu tiên (150a) của một việc có trong `stickies`. */
export interface SignalDto {
  readonly item: TaskRefDto;
  readonly important: boolean;
  /** Mốc đánh dấu, ISO UTC (151a); `null` khi không quan trọng, hay vừa đánh dấu ở tab này mà chưa đọc lại bảng. */
  readonly importantAt: string | null;
  /** `YYYY-MM-DD` giờ VN; `null` = không hạn. */
  readonly due: string | null;
  /** Nhãn Đang làm (195). */
  readonly doing: boolean;
}

export interface BoardDto {
  readonly layout: BoardLayout;
  readonly stickies: readonly StickyDto[];
  readonly today: TodayDto;
  /** Kế hoạch ngày mai (194): mục Hôm nay của ngày làm việc kế tiếp; `items` rỗng khi chưa có. */
  readonly plan: TodayListDto;
  readonly signals: readonly SignalDto[];
}

export const todoBoardQueryKey = ["todo", "board"] as const;

export const fetchBoard = (signal: AbortSignal): Promise<FetchResult<BoardDto>> =>
  getJson("/api/todo/board", signal, (json) => {
    const board = json as BoardDto;
    if (!Array.isArray(board.stickies) || !Array.isArray(board.today?.items) || !Array.isArray(board.plan?.items) || !Array.isArray(board.signals)) throw new Error("bad board");
    return board;
  });

/** Hạn của một lần ghi; quá hạn thì huỷ và coi là "chưa rõ đã lưu chưa". */
export const WRITE_TIMEOUT_MS = 15_000;

/** `unclear`: mất mạng, quá hạn hay câu trả lời hỏng, không biết server đã ghi chưa. */
export type WriteResult<T> =
  | { readonly kind: "ok"; readonly data: T }
  | { readonly kind: "http"; readonly status: number; readonly code: string }
  | { readonly kind: "unclear" };

/**
 * Ghi JSON, không bao giờ ném. Hạn dùng `setTimeout` + `AbortController` (không `AbortSignal.timeout`: đồng hồ giả của e2e không điều
 * khiển được hàm đó).
 */
async function write<T>(method: "POST" | "PUT" | "PATCH", url: string, body: unknown): Promise<WriteResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WRITE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.ok) return { kind: "ok", data: (await res.json()) as T };
    const json = (await res.json().catch(() => null)) as { error?: unknown } | null;
    return { kind: "http", status: res.status, code: typeof json?.error === "string" ? json.error : "" };
  } catch {
    return { kind: "unclear" };
  } finally {
    clearTimeout(timer);
  }
}

/** `spot` (159): chỗ trên bảng tự do; bảng là lưới hoặc khoá đã tạo sticky thì server bỏ qua. */
export const postSticky = (body: { readonly name: string; readonly color: number; readonly clientKey: string; readonly spot?: Spot }): Promise<WriteResult<StickyDto>> =>
  write("POST", "/api/todo/stickies", body);

export const postTask = (stickyId: number, body: { readonly title: string; readonly clientKey: string }): Promise<WriteResult<TaskDto>> =>
  write("POST", `/api/todo/stickies/${stickyId}/tasks`, body);

export const putTaskDone = (taskId: number, done: boolean): Promise<WriteResult<TaskDto>> => write("PUT", `/api/todo/tasks/${taskId}/done`, { done });

export const patchTask = (taskId: number, title: string): Promise<WriteResult<TaskDto>> => write("PATCH", `/api/todo/tasks/${taskId}`, { title });

export const putTaskDeleted = (taskId: number, deleted: boolean): Promise<WriteResult<unknown>> => write("PUT", `/api/todo/tasks/${taskId}/deleted`, { deleted });

export const putStickyDeleted = (stickyId: number, deleted: boolean): Promise<WriteResult<unknown>> =>
  write("PUT", `/api/todo/stickies/${stickyId}/deleted`, { deleted });

/** Mở sticky con của một việc (157): trả sticky con, mới hay đang có. */
export const putTaskChild = (taskId: number, spot?: Spot): Promise<WriteResult<StickyDto>> => write("PUT", `/api/todo/tasks/${taskId}/child`, spot === undefined ? {} : { spot });

/** Đặt chỗ việc (146): vào sticky `stickyId`, ngay trước việc `beforeId`, `null` = cuối. */
export const putTaskPlace = (taskId: number, body: { readonly stickyId: number; readonly beforeId: number | null }): Promise<WriteResult<unknown>> =>
  write("PUT", `/api/todo/tasks/${taskId}/place`, body);

/** Đặt chỗ sticky (146): ngay trước sticky `beforeId`, `null` = cuối. */
export const putStickyPlace = (stickyId: number, beforeId: number | null): Promise<WriteResult<unknown>> => write("PUT", `/api/todo/stickies/${stickyId}/place`, { beforeId });

export const patchSticky = (stickyId: number, body: { readonly name: string; readonly color: number }): Promise<WriteResult<StickyDto>> =>
  write("PATCH", `/api/todo/stickies/${stickyId}`, body);

/** Đưa vào hoặc bỏ khỏi Hôm nay của ngày `day` (147); `day` là ngày kế hoạch thì ghi vào Kế hoạch ngày mai (194). */
export const putTodayItem = (body: { readonly day: string; readonly item: TodayRefDto; readonly chosen: boolean }): Promise<WriteResult<unknown>> =>
  write("PUT", "/api/todo/today/item", body);

/** Đặt chỗ trong Hôm nay hay Kế hoạch ngày mai (147, 194): ngay trước `before`, `null` = cuối. */
export const putTodayPlace = (body: { readonly day: string; readonly item: TodayRefDto; readonly before: TodayRefDto | null }): Promise<WriteResult<unknown>> =>
  write("PUT", "/api/todo/today/place", body);

export const putStickySpot = (stickyId: number, spot: Spot): Promise<WriteResult<unknown>> => write("PUT", `/api/todo/stickies/${stickyId}/spot`, spot);

export const putBoardLayout = (command: LayoutCommand): Promise<WriteResult<unknown>> => write("PUT", "/api/todo/layout", command);

/** Mỗi lệnh một giá trị: hai tab đặt hai thứ khác nhau không ghi đè nhau (150a, 195). */
export const putImportant = (taskId: number, important: boolean): Promise<WriteResult<unknown>> =>
  write("PUT", "/api/todo/signals/important", { item: { kind: "task", id: taskId }, important });

export const putDue = (taskId: number, due: string | null): Promise<WriteResult<unknown>> => write("PUT", "/api/todo/signals/due", { item: { kind: "task", id: taskId }, due });

export const putDoing = (taskId: number, doing: boolean): Promise<WriteResult<unknown>> => write("PUT", "/api/todo/signals/doing", { item: { kind: "task", id: taskId }, doing });
