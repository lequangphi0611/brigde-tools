import dns from "node:dns";
import { afterEach, beforeEach, vi } from "vitest";

/** Tên không phân giải được trong test; `.invalid` không bao giờ có thật (RFC 2606). */
export const UNRESOLVABLE_HOST = "jira.nonexistent.invalid";

/**
 * Làm `UNRESOLVABLE_HOST` trả `ENOTFOUND` ngay, không hỏi DNS của máy (DNS chậm hơn hạn của test thì kết quả thành `timeout`, 154).
 * Chỉ thay bước phân giải tên: `fetch`, kết nối và việc phân loại lỗi vẫn chạy thật; host khác đi qua `lookup` gốc.
 * Gọi ở đầu file test. Trả hàm đếm số lần tên này được hỏi trong test đang chạy.
 */
export function stubUnresolvableHost(): () => number {
  let asked = 0;
  beforeEach(() => {
    asked = 0;
    const real = dns.lookup as (...args: unknown[]) => void;
    vi.spyOn(dns, "lookup").mockImplementation(((...args: unknown[]) => {
      if (args[0] !== UNRESOLVABLE_HOST) return real.apply(dns, args);
      asked++;
      const callback = args.at(-1) as (err: NodeJS.ErrnoException) => void;
      const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${UNRESOLVABLE_HOST}`), {
        code: "ENOTFOUND",
        errno: -3008,
        syscall: "getaddrinfo",
        hostname: UNRESOLVABLE_HOST,
      });
      process.nextTick(callback, error);
    }) as unknown as typeof dns.lookup);
  });
  afterEach(() => {
    vi.mocked(dns.lookup).mockRestore();
  });
  return () => asked;
}
