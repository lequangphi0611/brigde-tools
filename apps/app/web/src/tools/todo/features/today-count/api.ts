import type { QueryClient } from "@tanstack/react-query";
import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import type { Loaded } from "../../../../shared/api/polled.ts";

export interface TodayCountDto {
  readonly openCount: number;
}

/** Không nằm dưới `["todo","board"]` (vá bảng huỷ mọi lượt đọc dưới khoá đó); có tên người xem để đổi người không thấy số của nhau. */
export const todayCountQueryKey = (username: string | null) => ["todo", "today-count", username] as const;

export const fetchTodayCount = (signal: AbortSignal): Promise<FetchResult<TodayCountDto>> =>
  getJson("/api/todo/today/open-count", signal, (json) => {
    const dto = json as TodayCountDto;
    if (!Number.isInteger(dto.openCount)) throw new Error("bad open count");
    return dto;
  });

/**
 * Ghi số suy từ bảng vào cache đếm, để lúc chuyển sang hỏi server thì đang hiện đúng số này. `read` được gọi lúc ghi; `null` = chưa đọc
 * được bảng, giữ số đang có. Lượt đếm đang chạy bị huỷ trước, không thì câu trả lời của nó đè số mới.
 */
export function publishTodayCount(client: QueryClient, username: string, read: () => number | null): void {
  if (read() === null) return;
  const queryKey = todayCountQueryKey(username);
  const write = (): void => {
    const openCount = read();
    if (openCount === null) return;
    const loaded: Loaded<TodayCountDto> = { kind: "ok", data: { openCount } };
    client.setQueryData(queryKey, loaded);
  };
  if (client.isFetching({ queryKey, exact: true }) > 0) void client.cancelQueries({ queryKey, exact: true }).then(write);
  else write();
}
