import { describe, expect, it } from "vitest";
import { visibleResults } from "./result-dismissals.ts";

const list = [{ id: 1 }, { id: 2 }];

describe("206 ẩn kết quả đã đóng", () => {
  it("đang gửi hay đã gửi xong: ẩn, kể cả khi lần đọc cũ về muộn", () => {
    expect(visibleResults(list, new Map([[1, null]]), 9_999)).toEqual([{ id: 2 }]);
  });
  it("gửi hỏng: hiện lại từ lần đọc sau lúc hỏng", () => {
    expect(visibleResults(list, new Map([[1, 500]]), 400)).toEqual([{ id: 2 }]);
    expect(visibleResults(list, new Map([[1, 500]]), 600)).toEqual(list);
  });
});
