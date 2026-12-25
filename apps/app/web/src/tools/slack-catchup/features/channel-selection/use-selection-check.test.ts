import { describe, expect, it } from "vitest";
import { visibleFlight, type CheckFlight } from "./use-selection-check.ts";

const result = { input: { channels: [], from: "", to: "" }, outcome: { kind: "failed" } } as const;
const running: CheckFlight = { revision: 1, listStamp: null, result: null };
const done: CheckFlight = { revision: 1, listStamp: 20, result };

describe("visibleFlight", () => {
  it("danh sách tải lại khi đang kiểm: request vẫn được giữ", () => {
    expect(visibleFlight(running, 1, 10)).toBe(running);
    expect(visibleFlight(running, 1, 20)).toBe(running);
  });

  it("kết quả hiện trên bản danh sách lúc nó về, danh sách mới hơn thì ẩn", () => {
    expect(visibleFlight(done, 1, 20)).toBe(done);
    expect(visibleFlight(done, 1, 30)).toBeNull();
  });

  it("lựa chọn đổi thì bỏ cả request đang chạy lẫn kết quả", () => {
    expect(visibleFlight(running, 2, 10)).toBeNull();
    expect(visibleFlight(done, 2, 20)).toBeNull();
    expect(visibleFlight(null, 1, 20)).toBeNull();
  });
});
