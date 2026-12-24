import { describe, expect, it } from "vitest";
import { createDockStore } from "./dock-store.ts";

describe("dock store (146)", () => {
  it("lỗi của bảng: câu mới thay câu cũ, đóng thì mất", () => {
    const dock = createDockStore();
    dock.report("một");
    dock.report("hai");
    expect(dock.snapshot().boardError).toBe("hai");
    dock.report(null);
    expect(dock.snapshot().boardError).toBeNull();
  });

  it("bỏ hết khi đổi người: đời mới, lượt gửi cũ nhận ra", () => {
    const dock = createDockStore();
    dock.report("x");
    const epoch = dock.epoch();
    dock.reset();
    expect(dock.snapshot().boardError).toBeNull();
    expect(dock.epoch()).not.toBe(epoch);
  });

  it("ngăn xếp hoàn tác: xoá lại cùng thứ thì không thành hai mục; bỏ mục nào chỉ mất mục đó", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    const c = { kind: "task", id: 3, title: "C" } as const;
    const s = { kind: "sticky", id: 1, name: "S", openCount: 2 } as const;
    for (const item of [a, c, s, a]) dock.deleted(item);
    expect(dock.snapshot().undo).toEqual([c, s, a]);
    dock.remove(s);
    expect(dock.snapshot().undo).toEqual([c, a]);
  });

  it("lỗi hoàn tác và lỗi của bảng không đứng cùng lúc; xoá thêm hay đóng mục thì câu cũ mất", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    dock.deleted(a);
    dock.report("bảng");
    dock.undoFailed("hoàn tác");
    expect(dock.snapshot()).toMatchObject({ boardError: null, undoError: "hoàn tác" });
    dock.report("bảng");
    expect(dock.snapshot().undoError).toBeNull();
    dock.undoFailed("hoàn tác");
    dock.deleted({ kind: "task", id: 2, title: "B" });
    expect(dock.snapshot().undoError).toBeNull();
    dock.undoFailed("hoàn tác");
    dock.remove(a);
    expect(dock.snapshot().undoError).toBeNull();
  });

  it("hoàn tác xong: bỏ mục, hiện câu đã lấy lại và xin focus; câu ở lại khi đóng một mục còn lại (AC-25)", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    const c = { kind: "task", id: 3, title: "C" } as const;
    dock.deleted(a);
    dock.deleted(c);
    dock.undoFailed("hoàn tác");
    dock.restored(c, { kind: "restored", text: "Đã lấy lại “C”." });
    expect(dock.snapshot()).toMatchObject({ undo: [a], undoError: null, boardError: null, notice: { kind: "restored", text: "Đã lấy lại “C”." }, focus: { kind: "task", id: 3 } });
    dock.remove(a);
    expect(dock.snapshot().notice?.text).toBe("Đã lấy lại “C”.");
    dock.closeNotice();
    expect(dock.snapshot().notice).toBeNull();
  });

  it("mỗi lần lấy lại là một câu mới để nút phụ khoá lại (AC-26)", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    dock.restored(a, { kind: "restored", text: "x" });
    const first = dock.snapshot().notice!.seq;
    dock.restored(a, { kind: "restored", text: "x" });
    expect(dock.snapshot().notice!.seq).toBeGreaterThan(first);
  });

  it.each([
    ["xoá thứ khác", (dock: ReturnType<typeof createDockStore>) => dock.deleted({ kind: "task", id: 2, title: "B" })],
    ["bắt đầu một lệnh xoá", (dock: ReturnType<typeof createDockStore>) => dock.report(null)],
    ["lỗi của bảng", (dock: ReturnType<typeof createDockStore>) => dock.report("lỗi")],
    ["lỗi hoàn tác", (dock: ReturnType<typeof createDockStore>) => dock.undoFailed("lỗi")],
    ["đổi người", (dock: ReturnType<typeof createDockStore>) => dock.reset()],
  ])("câu đã lấy lại mất khi %s (AC-25)", (_label, act) => {
    const dock = createDockStore();
    dock.restored({ kind: "task", id: 1, title: "A" }, { kind: "restored", text: "x" });
    act(dock);
    expect(dock.snapshot().notice).toBeNull();
  });

  it("thông báo mới thay câu cũ và lỗi; bỏ lỗi cũ không bỏ thông báo", () => {
    const dock = createDockStore();
    dock.report("lỗi");
    dock.inform("Đã chuyển");
    expect(dock.snapshot()).toMatchObject({ boardError: null, notice: { kind: "moved", text: "Đã chuyển" } });
    dock.clearError();
    expect(dock.snapshot().notice?.text).toBe("Đã chuyển");
    dock.report("lỗi");
    dock.clearError();
    expect(dock.snapshot().boardError).toBeNull();
  });

  it("158: câu kèm Hiện lại thay câu lỗi; dropChild chỉ bỏ câu đó", () => {
    const dock = createDockStore();
    const root = { taskId: 3, stickyId: 1, title: "P" };
    dock.report("lỗi");
    dock.child(root, "đã ẩn");
    expect(dock.snapshot()).toMatchObject({ boardError: null, notice: { kind: "child", text: "đã ẩn", root } });
    dock.dropChild();
    expect(dock.snapshot().notice).toBeNull();
    dock.inform("khác");
    dock.dropChild();
    expect(dock.snapshot().notice?.text).toBe("khác");
  });

  it("158 AC-7: việc gốc tự mở lại thay câu báo thường, không thay câu lỗi", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    dock.inform("Đã chuyển");
    const seen = dock.reopens();
    dock.reopened("tự mở lại", "A");
    expect(dock.snapshot().notice).toMatchObject({ kind: "moved", text: "tự mở lại", full: "A" });
    expect(dock.reopens()).not.toBe(seen);
    dock.report("lỗi");
    dock.reopened("tự mở lại", "A");
    expect(dock.snapshot()).toMatchObject({ boardError: "lỗi", notice: null });
    dock.report(null);
    dock.deleted(a);
    dock.undoFailed("chưa hoàn tác được");
    dock.reopened("tự mở lại", "A");
    expect(dock.snapshot()).toMatchObject({ undoError: "chưa hoàn tác được", notice: null });
  });

  it("158 AC-7: nhịp khoá Hoàn tác còn nguyên khi câu Đã lấy lại bị thay; giữ câu đang có khi không có câu mới", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    dock.deleted(a);
    dock.restored(a, { kind: "restored", text: "Đã lấy lại" });
    const lock = dock.snapshot().afterUndo;
    expect(lock).not.toBeNull();
    dock.reopened("tự mở lại", "A");
    expect(dock.snapshot().afterUndo).toBe(lock);
    dock.deleted(a);
    expect(dock.snapshot().afterUndo).toBeNull();
    dock.reopened("tự mở lại", "A");
    dock.restored(a, null);
    expect(dock.snapshot()).toMatchObject({ notice: { text: "tự mở lại" }, undo: [] });
    expect(dock.snapshot().afterUndo).not.toBeNull();
  });

  it("158: câu vừa ẩn không thay câu lỗi đang hiện", () => {
    const dock = createDockStore();
    const root = { taskId: 3, stickyId: 1, title: "P" };
    dock.report("lỗi");
    dock.hidden(root, "đã ẩn");
    expect(dock.snapshot()).toMatchObject({ boardError: "lỗi", notice: null });
    dock.report(null);
    dock.deleted({ kind: "task", id: 1, title: "A" });
    dock.undoFailed("chưa hoàn tác được");
    dock.hidden(root, "đã ẩn");
    expect(dock.snapshot()).toMatchObject({ undoError: "chưa hoàn tác được", notice: null });
    dock.clearErrors();
    expect(dock.snapshot()).toMatchObject({ boardError: null, undoError: null });
    dock.hidden(root, "đã ẩn");
    expect(dock.snapshot().notice).toMatchObject({ kind: "child", text: "đã ẩn", root });
  });

  it("158: câu tự mở lại bị lỗi chặn thì không tính là đã báo", () => {
    const dock = createDockStore();
    dock.report("lỗi");
    const seen = dock.reopens();
    dock.reopened("tự mở lại", "A");
    expect(dock.reopens()).toBe(seen);
  });
});

describe("dock store: lối lấy lại cách xếp cũ (159 AC-12)", () => {
  const spots = [{ stickyId: 1, x: 1, y: 2 }];
  const notice = (dock: ReturnType<typeof createDockStore>) => dock.snapshot().notice;

  it("hiện câu kèm chỗ đã giữ; câu khác thay vào thì mất", () => {
    const dock = createDockStore();
    dock.replaced("Đã xếp lại", spots, dock.layoutToken());
    expect(notice(dock)).toMatchObject({ kind: "replaced", spots, failed: false, gridDone: false });
    dock.inform("Đã chuyển");
    expect(notice(dock)!.kind).toBe("moved");
  });

  it("đã đổi kiểu bảng sau lần kéo thì câu tới muộn không hiện; câu đang hiện mất", () => {
    const dock = createDockStore();
    const token = dock.layoutToken();
    dock.dropReplaced();
    dock.replaced("Đã xếp lại", spots, token);
    expect(notice(dock)).toBeNull();
    dock.replaced("Đã xếp lại", spots, dock.layoutToken());
    dock.dropReplaced();
    expect(notice(dock)).toBeNull();
  });

  it("câu khác loại không bị dropReplaced bỏ", () => {
    const dock = createDockStore();
    dock.inform("Đã chuyển");
    dock.dropReplaced();
    expect(notice(dock)!.kind).toBe("moved");
  });

  it("đang là câu lỗi thì sticky ẩn hay việc tự mở lại (có thể từ tab khác) không thay", () => {
    const dock = createDockStore();
    dock.replacedFailed("Chưa lấy lại được", spots, true);
    dock.hidden({ taskId: 1, stickyId: 1, title: "A" }, "đã ẩn");
    dock.reopened("tự mở lại", "A");
    expect(notice(dock)).toMatchObject({ kind: "replaced", failed: true, gridDone: true });
  });
});
