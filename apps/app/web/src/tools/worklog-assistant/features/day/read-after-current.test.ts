import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { readAfterCurrent } from "./read-after-current.ts";

function setup() {
  const client = new QueryClient();
  const pending: Array<() => void> = [];
  let calls = 0;
  const options = { queryKey: ["d"], enabled: false, retry: false, queryFn: () => new Promise<number>((resolve) => pending.push(() => resolve(++calls))) };
  const observer = new QueryObserver<number>(client, options);
  const off = observer.subscribe(() => {});
  const fetching = () => client.isFetching({ queryKey: ["d"], exact: true }) > 0;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const answer = async () => {
    pending.shift()!();
    await tick();
  };
  return { observer, off, pending, fetching, answer, tick, read: () => readAfterCurrent((o) => observer.refetch(o), fetching) };
}

describe("207 đọc sau lần đang chạy", () => {
  it("đang tải lần đầu: đợi xong rồi đọc thêm đúng một lần, kể cả khi hai nơi cùng gọi", async () => {
    const s = setup();
    void s.observer.refetch();
    const both = [s.read(), s.read()];
    await s.tick();
    expect(s.pending).toHaveLength(1);
    await s.answer();
    expect(s.pending).toHaveLength(1);
    await s.answer();
    await Promise.all(both);
    expect([s.pending.length, s.observer.getCurrentResult().data]).toEqual([0, 2]);
    s.off();
  });
  it("không có lần nào đang chạy: đọc ngay một lần", async () => {
    const s = setup();
    const done = s.read();
    await s.tick();
    expect(s.pending).toHaveLength(1);
    await s.answer();
    await done;
    expect(s.pending).toHaveLength(0);
    s.off();
  });
});
