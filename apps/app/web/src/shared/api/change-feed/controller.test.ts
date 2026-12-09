import { describe, expect, it, vi } from "vitest";
import { createFeedController } from "./controller.ts";

function setup(hidden = false) {
  const invalidateQueries = vi.fn((_f?: unknown, _o?: unknown) => Promise.resolve());
  const onSessionChanged = vi.fn();
  const state = { hidden };
  const c = createFeedController({ client: { invalidateQueries }, isHidden: () => state.hidden, onSessionChanged });
  return { c, invalidateQueries, onSessionChanged, state };
}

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
  });

  it("lần open đầu và open sau khi mất → tải lại mọi query một lần để bắt kịp", () => {
    const { c, invalidateQueries } = setup();
    c.handleStatus("connecting");
    c.handleStatus("open");
    expect(invalidateQueries).toHaveBeenCalledTimes(1);
    c.handleStatus("closed");
    expect(invalidateQueries).toHaveBeenCalledTimes(2); // closed → tải lại
    c.handleStatus("closed");
    c.handleStatus("open");
    expect(invalidateQueries).toHaveBeenCalledTimes(3); // có lại → tải lại để bắt kịp
    c.handleStatus("open");
    expect(invalidateQueries).toHaveBeenCalledTimes(3);
  });

  it("unauthenticated (kể cả lần nối đầu, vd. quyền/phiên đổi trước khi luồng mở): tải lại mọi query một lần để 401/403 dẫn trang đi", () => {
    const a = setup();
    a.c.handleStatus("connecting");
    a.c.handleStatus("unauthenticated");
    a.c.handleStatus("unauthenticated");
    expect(a.invalidateQueries).toHaveBeenCalledTimes(1);
    const b = setup();
    b.c.handleStatus("open");
    b.invalidateQueries.mockClear();
    b.c.handleStatus("connecting");
    b.c.handleStatus("unauthenticated");
    expect(b.invalidateQueries).toHaveBeenCalledTimes(1);
  });
});
