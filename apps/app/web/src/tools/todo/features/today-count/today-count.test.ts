import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { publishTodayCount, todayCountQueryKey } from "./api.ts";
import { countEnabled, todayCountBadge } from "./today-count-logic.ts";

describe("196 số ở menu", () => {
  it("AC-1: huy hiệu thông tin kèm câu cho trình đọc màn hình; số luôn là số thật", () => {
    expect(todayCountBadge(3)).toEqual({ count: 3, description: "Hôm nay còn 3 việc chưa xong", tone: "info", testId: "todo-nav-count" });
    expect(todayCountBadge(21)?.count).toBe(21);
  });

  it("AC-2: 0 việc thì không có huy hiệu", () => {
    expect(todayCountBadge(0)).toBeNull();
  });

  it("AC-11: chỉ hỏi route đếm khi biết người xem, ở ngoài /todo, không còn lệnh đang gửi và luồng đẩy đã ngã ngũ", () => {
    const idle = { username: "mai", pathname: "/", boardBusy: false, feed: "open" as const };
    expect(countEnabled(idle)).toBe(true);
    expect(countEnabled({ ...idle, feed: "closed" })).toBe(true);
    expect(countEnabled({ ...idle, username: null })).toBe(false);
    expect(countEnabled({ ...idle, pathname: "/todo" })).toBe(false);
    expect(countEnabled({ ...idle, pathname: "/todo/" })).toBe(false);
    expect(countEnabled({ ...idle, boardBusy: true })).toBe(false);
    // Hỏi trước khi luồng mở thì lần mở đầu tải lại mọi query: thành hai request.
    expect(countEnabled({ ...idle, feed: "connecting" })).toBe(false);
  });

  it("AC-8: khoá cache có tên người xem và nằm ngoài khoá của bảng", () => {
    expect(todayCountQueryKey("mai")).toEqual(["todo", "today-count", "mai"]);
    expect(todayCountQueryKey("binh")).not.toEqual(todayCountQueryKey("mai"));
  });

  it("AC-4: ghi số từ bảng vào cache đếm; lượt đếm đang chạy bị huỷ để không đè số mới", async () => {
    const client = new QueryClient();
    const queryKey = todayCountQueryKey("mai");
    let answer!: (value: unknown) => void;
    const pending = client.fetchQuery({ queryKey, queryFn: () => new Promise((resolve) => (answer = resolve)) }).catch(() => undefined);
    publishTodayCount(client, "mai", () => 2);
    await pending;
    answer({ kind: "ok", data: { openCount: 3 } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.getQueryData(queryKey)).toEqual({ kind: "ok", data: { openCount: 2 } });
  });

  it("bảng chưa đọc được thì giữ số đang có, không huỷ lượt đếm", () => {
    const client = new QueryClient();
    const queryKey = todayCountQueryKey("mai");
    client.setQueryData(queryKey, { kind: "ok", data: { openCount: 3 } });
    publishTodayCount(client, "mai", () => null);
    expect(client.getQueryData(queryKey)).toEqual({ kind: "ok", data: { openCount: 3 } });
  });
});
