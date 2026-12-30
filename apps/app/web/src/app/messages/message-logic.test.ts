import { describe, expect, it } from "vitest";
import { barOf, newIdsAfter, seenChunks, switchLocked, unreadDescription, unseenInfoIds } from "./message-logic.ts";
import type { MessageDto } from "./api.ts";

const message = (id: number, level: "info" | "important" = "info", read = false): MessageDto => ({ id, level, body: `tin ${id}`, sentAt: "2026-12-01T03:00:00Z", read });

describe("tin của tôi (223)", () => {
  it("thanh ngang: tin quan trọng đầu danh sách, đếm số tin còn lại", () => {
    expect(barOf([])).toBeNull();
    expect(barOf([message(2, "important"), message(1, "important")])).toEqual({ message: message(2, "important"), others: 1 });
    expect(barOf([message(1, "important")])?.others).toBe(0);
  });

  it("seen chỉ gửi tin Thông tin chưa đọc chưa gửi lần nào", () => {
    const list = [message(1), message(2, "important"), message(3, "info", true), message(4)];
    expect(unseenInfoIds(list, new Set())).toEqual([1, 4]);
    expect(unseenInfoIds(list, new Set([1]))).toEqual([4]);
  });

  it("quá 200 id thì chia lượt", () => {
    const ids = Array.from({ length: 401 }, (_, i) => i + 1);
    expect(seenChunks(ids).map((c) => c.length)).toEqual([200, 200, 1]);
    expect(seenChunks([])).toEqual([]);
  });

  it("nhãn Mới cộng dồn suốt lần xem, không đổi tham chiếu khi không có gì thêm", () => {
    const first = newIdsAfter(new Set(), [message(1), message(2, "important")]);
    expect([...first]).toEqual([1]);
    expect(newIdsAfter(first, [message(1, "info", true)])).toBe(first);
    expect([...newIdsAfter(first, [message(3), message(1, "info", true)])]).toEqual([1, 3]);
  });

  it("nút Đã hiểu khoá khi thanh đổi sang tin khác, không khoá tin hiện lần đầu", () => {
    expect(switchLocked(null, 5)).toBe(false);
    expect(switchLocked(5, 5)).toBe(false);
    expect(switchLocked(5, 6)).toBe(true);
    expect(switchLocked(5, null)).toBe(false);
  });

  it("mô tả số chưa đọc cho trình đọc màn hình, dùng số thật", () => {
    expect(unreadDescription(120)).toBe("120 tin nhắn chưa đọc");
  });
});
