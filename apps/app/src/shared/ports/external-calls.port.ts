/** Hệ ngoài app gọi tới (222, ADR-0086). */
export type ExternalService = "github" | "jira" | "slack" | "ai";

/**
 * Kết quả của một lần gọi, nhìn từ phía hệ ngoài: `ok` trả lời dùng được, kể cả khi từ chối vì token, key hay dữ liệu của người dùng; `failed` không
 * trả lời dùng được; `limited` bảo app gọi chậm lại; `uncounted` không tính (người dùng đã bỏ, chưa gọi ra ngoài, admin đang thử địa chỉ).
 */
export type ExternalOutcome = "ok" | "failed" | "limited" | "uncounted";

/** Port: đo các lần gọi hệ ngoài (222). Chỉ ghi nhận vào bộ nhớ, không I/O, không ném. */
export interface ExternalCalls {
  /** Bắt đầu một lần gọi; gọi hàm trả về đúng một lần khi có kết quả. Dù `uncounted`, thời gian chờ vẫn được trừ khỏi thời gian xử lý của route. */
  start(service: ExternalService, tool: string): (outcome: ExternalOutcome) => void;
}

/** Bản không làm gì (test, lệnh CLI). */
export const noExternalCalls: ExternalCalls = { start: () => () => {} };

/** Đo một lần gọi trả promise. Kết quả và lỗi đi qua nguyên vẹn. */
export async function measuredCall<T>(
  calls: ExternalCalls,
  service: ExternalService,
  tool: string,
  call: () => Promise<T>,
  outcomeOf: { readonly value: (value: T) => ExternalOutcome; readonly error: (error: unknown) => ExternalOutcome },
): Promise<T> {
  const end = calls.start(service, tool);
  let value: T;
  try {
    value = await call();
  } catch (e) {
    end(outcomeOf.error(e));
    throw e;
  }
  end(outcomeOf.value(value));
  return value;
}

/** Chờ vì hệ ngoài mà không phải một lần gọi: hệ ngoài bảo đợi, dùng chung lần gọi của request khác, hay chỉ là thử. Trừ khỏi route, không đếm. */
export function waitedCall<T>(calls: ExternalCalls, service: ExternalService, tool: string, call: () => Promise<T>): Promise<T> {
  return measuredCall(calls, service, tool, call, { value: () => "uncounted", error: () => "uncounted" });
}
