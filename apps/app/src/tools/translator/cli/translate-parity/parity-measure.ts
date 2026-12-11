/**
 * Lớp đo của `translate-parity` (070, D-5, D-8): bọc `AiProvider` để ghi mỗi lần gọi (`ms`, kết quả, số request HTTP)
 * và bọc `fetch` để đếm request. Không đọc nội dung: request/response được chuyển nguyên, không clone, không ghi URL.
 */

import { AiCallFailure, type AiProvider } from "@app/ai-core";
import type { CallRecord, CallResult, Side } from "./parity-report.ts";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface CountingFetch {
  /** Chuyển nguyên đối số tới `fetch` bên trong, chỉ tăng bộ đếm trước khi gọi. */
  readonly fetch: FetchLike;
  /** Số request đã gửi từ lúc dựng. */
  count(): number;
}

/** `fetch` chỉ đếm (D-8): không đọc/clone body, không ghi URL, không đổi đối số. */
export function createCountingFetch(inner: FetchLike): CountingFetch {
  let n = 0;
  return {
    fetch: (input, init) => {
      n++;
      return init === undefined ? inner(input) : inner(input, init);
    },
    count: () => n,
  };
}

export interface CallMeterOptions {
  /** Đồng hồ đo (ms, tăng đơn điệu; mặc định `performance.now`). Kết quả làm tròn thành số nguyên. */
  readonly elapsed: () => number;
  /** Số request HTTP đã gửi (bộ đếm của `fetch` phía API). */
  readonly requestCount: () => number;
}

export interface CallMeter {
  /** Bọc provider của một phía: mỗi lần gọi thêm một `CallRecord` vào danh sách đang mở. */
  wrap(side: Side, provider: AiProvider): AiProvider;
  /** Lấy và xoá các lần gọi đã ghi từ lần `take` trước (lần gọi tuần tự nên đúng là của mẫu/phía vừa dịch). */
  take(): CallRecord[];
}

const resultOf = (e: unknown): CallResult => (e instanceof AiCallFailure ? e.reason : "internal");

export function createCallMeter(options: CallMeterOptions): CallMeter {
  let records: CallRecord[] = [];
  return {
    wrap(side, provider) {
      return {
        id: provider.id,
        async call(request, callOptions) {
          const before = options.requestCount();
          const t0 = options.elapsed();
          let result: CallResult = "ok";
          try {
            return await provider.call(request, callOptions);
          } catch (e) {
            result = resultOf(e);
            throw e;
          } finally {
            const ms = Math.max(0, Math.round(options.elapsed() - t0));
            records.push(side === "anthropic-api" ? { ms, result, requests: options.requestCount() - before } : { ms, result });
          }
        },
      };
    },
    take() {
      const out = records;
      records = [];
      return out;
    },
  };
}
