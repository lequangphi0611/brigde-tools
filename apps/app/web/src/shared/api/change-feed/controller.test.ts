import { describe, expect, it, vi } from "vitest";
import { createFeedController } from "./controller.ts";

function setup(hidden = false) {
  const invalidateQueries = vi.fn((_f?: unknown, _o?: unknown) => Promise.resolve());
  const fetching = { count: 0 };
  const isFetching = vi.fn((_f?: unknown) => fetching.count);
  const onSessionChanged = vi.fn();
  const state = { hidden };
  const c = createFeedController({ client: { invalidateQueries, isFetching }, isHidden: () => state.hidden, onSessionChanged });
  return { c, invalidateQueries, isFetching, fetching, onSessionChanged, state };
}

const REMINDER = ["worklog-assistant", "reminder"];
const reminderCalls = (calls: unknown[][]) => calls.filter(([f]) => JSON.stringify((f as { queryKey?: unknown }).queryKey) === JSON.stringify(REMINDER));

describe("createFeedController (D-8)", () => {
  it("chủ đề → invalidateQueries từng key, cancelRefetch:false, refetchType active", () => {
    const { c, invalidateQueries } = setup();
    c.handleChange(["translator.queue", "translator.status"]);
    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ["translator", "queue"], refetchType: "active" }, { cancelRefetch: false }],
      [{ queryKey: ["translator", "status"], refetchType: "active" }, { cancelRefetch: false }],
      [{ queryKey: ["translator", "status-summary"], refetchType: "active" }, { cancelRefetch: false }],
    ]);
  });

  it("chủ đề lạ: không làm gì", () => {
    const { c, invalidateQueries } = setup();
    c.handleChange(["nope"]);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("tab ẩn: chỉ đánh dấu cũ (refetchType none), không tải lại", () => {
    const { c, invalidateQueries } = setup(true);
    c.handleChange(["translator.issues"]);
    expect((invalidateQueries.mock.calls as unknown as Array<[{ refetchType: string }]>).every(([f]) => f.refetchType === "none")).toBe(true);
  });

  it("app.session: đọc lại phiên rồi tải lại mọi query", () => {
    const { c, invalidateQueries, onSessionChanged } = setup();
    c.handleChange(["app.session"]);
    expect(onSessionChanged).toHaveBeenCalledOnce();
    expect(invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ refetchType: "active", predicate: expect.any(Function) }), { cancelRefetch: false });
  });

  it("tải lại chung bỏ query phiên (đọc lại riêng qua onSessionChanged)", () => {
    const { c, invalidateQueries, onSessionChanged } = setup();
    c.handleStatus("open");
    expect(onSessionChanged).toHaveBeenCalledOnce();
    const filters = invalidateQueries.mock.calls[0]?.[0] as { predicate: (q: { queryKey: unknown[] }) => boolean };
    expect(filters.predicate({ queryKey: ["app", "session"] })).toBe(false);
    expect(filters.predicate({ queryKey: ["translator", "queue"] })).toBe(true);
    expect(filters.predicate({ queryKey: ["app", "setup-info"] })).toBe(true);
    // Query nhắc (092) đi đường riêng (tải lại thêm sau lần đang chạy), không nằm trong lần tải lại chung.
    expect(filters.predicate({ queryKey: REMINDER })).toBe(false);
    expect(invalidateQueries.mock.calls[1]).toEqual([{ queryKey: REMINDER, refetchType: "active" }, { cancelRefetch: false }]);
  });

  it("lần open đầu và open sau khi mất → tải lại mọi query một lần để bắt kịp", () => {
    const { c, onSessionChanged } = setup();
    c.handleStatus("connecting");
    c.handleStatus("open");
    expect(onSessionChanged).toHaveBeenCalledTimes(1);
    c.handleStatus("closed");
    expect(onSessionChanged).toHaveBeenCalledTimes(2); // closed → tải lại
    c.handleStatus("closed");
    c.handleStatus("open");
    expect(onSessionChanged).toHaveBeenCalledTimes(3); // có lại → tải lại để bắt kịp
    c.handleStatus("open");
    expect(onSessionChanged).toHaveBeenCalledTimes(3);
  });

  it("unauthenticated (kể cả lần nối đầu, vd. quyền/phiên đổi trước khi luồng mở): tải lại mọi query một lần để 401/403 dẫn trang đi", () => {
    const a = setup();
    a.c.handleStatus("connecting");
    a.c.handleStatus("unauthenticated");
    a.c.handleStatus("unauthenticated");
    expect(a.onSessionChanged).toHaveBeenCalledTimes(1);
    const b = setup();
    b.c.handleStatus("open");
    b.onSessionChanged.mockClear();
    b.c.handleStatus("connecting");
    b.c.handleStatus("unauthenticated");
    expect(b.onSessionChanged).toHaveBeenCalledTimes(1);
  });

  describe("query nhắc (092): tín hiệu tới lúc query đang tải không bị gộp mất", () => {
    it("không đang tải: tải lại đúng một lần", async () => {
      const { c, invalidateQueries } = setup();
      c.handleChange(["worklog-assistant.reminder"]);
      await Promise.resolve();
      await Promise.resolve();
      expect(reminderCalls(invalidateQueries.mock.calls)).toEqual([[{ queryKey: REMINDER, refetchType: "active" }, { cancelRefetch: false }]]);
    });

    it("đang tải (vd lần đầu trả counting, lần đếm nền xong ngay sau): tải lại thêm một lần SAU khi lần đang chạy xong", async () => {
      const { c, invalidateQueries, fetching } = setup();
      let finishInFlight!: () => void;
      invalidateQueries.mockImplementationOnce(() => new Promise<void>((resolve) => (finishInFlight = resolve)));
      fetching.count = 1;
      c.handleChange(["worklog-assistant.reminder"]);
      expect(reminderCalls(invalidateQueries.mock.calls)).toHaveLength(1); // lần này chỉ gộp vào lần đang chạy
      await Promise.resolve();
      expect(reminderCalls(invalidateQueries.mock.calls)).toHaveLength(1); // chưa xong: chưa tải lại
      fetching.count = 0;
      finishInFlight();
      await Promise.resolve();
      await Promise.resolve();
      expect(reminderCalls(invalidateQueries.mock.calls)).toEqual([
        [{ queryKey: REMINDER, refetchType: "active" }, { cancelRefetch: false }],
        [{ queryKey: REMINDER, refetchType: "active" }, { cancelRefetch: false }],
      ]);
    });

    it("lần open đầu (bắt kịp tín hiệu ghi nhận trước khi luồng mở) trong lúc lần tải đầu đang chạy: cũng tải lại sau khi nó xong", async () => {
      const { c, invalidateQueries, fetching } = setup();
      fetching.count = 1;
      c.handleStatus("open");
      await Promise.resolve();
      await Promise.resolve();
      expect(reminderCalls(invalidateQueries.mock.calls)).toHaveLength(2);
    });

    it("chủ đề translator đang tải: giữ hành vi 052 (không tải thêm)", async () => {
      const { c, invalidateQueries, fetching } = setup();
      fetching.count = 1;
      c.handleChange(["translator.queue"]);
      await Promise.resolve();
      await Promise.resolve();
      expect(invalidateQueries).toHaveBeenCalledTimes(1);
    });
  });
});

describe("createFeedController + QueryClient thật (092: lần tải đầu trả counting, tín hiệu tới khi nó còn đang chạy)", () => {
  it("query nhắc kết thúc ở câu trả lời sau tín hiệu, không kẹt ở câu trả lời trước đó", async () => {
    const { QueryClient, QueryObserver } = await import("@tanstack/react-query");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
    const answers = ["counting", "ok"];
    const pending: Array<() => void> = [];
    let served = 0;
    const observer = new QueryObserver<string>(client, {
      queryKey: REMINDER,
      queryFn: () => {
        const answer = answers[Math.min(served, answers.length - 1)]!; // server trả lời lúc nhận request
        served += 1;
        return new Promise<string>((resolve) => pending.push(() => resolve(answer)));
      },
    });
    const unsubscribe = observer.subscribe(() => {});
    expect(served).toBe(1); // lần tải đầu đang chạy, server đã trả "counting"
    const c = createFeedController({ client, isHidden: () => false, onSessionChanged: () => {} });
    c.handleChange(["worklog-assistant.reminder"]); // lần đếm nền xong → tín hiệu tới trong lúc lần đầu còn đang chạy
    pending.shift()!();
    await vi.waitFor(() => expect(served).toBe(2));
    pending.shift()!();
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("ok"));
    unsubscribe();
    client.clear();
  });
});
