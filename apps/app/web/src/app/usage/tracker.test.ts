import { describe, expect, it } from "vitest";
import type { Screen } from "./screen.ts";
import { createUsageTracker } from "./tracker.ts";

const MIN = 60_000;
const todo: Screen = { tool: "todo", path: "/todo" };
const inbox: Screen = { tool: "translator", path: "/" };

function setup() {
  const state = { time: 0, hidden: false };
  const sent: string[] = [];
  const tracker = createUsageTracker({ send: (screen) => sent.push(screen.tool), now: () => state.time, isHidden: () => state.hidden });
  const hide = () => {
    state.hidden = true;
    tracker.away();
  };
  const show = (focused = true) => {
    state.hidden = false;
    tracker.back(focused);
  };
  const pass = (ms: number) => (state.time += ms);
  return { tracker, sent, hide, show, pass };
}

describe("báo lượt mở (220)", () => {
  it("mỗi màn mới một lượt, cùng màn không lặp", () => {
    const { tracker, sent } = setup();
    tracker.screen(todo);
    tracker.screen(todo);
    tracker.screen(inbox);
    expect(sent).toEqual(["todo", "translator"]);
  });

  it("tab ẩn: chưa báo, hiện thì báo một lần cho màn đang mở", () => {
    const { tracker, sent, hide, show, pass } = setup();
    hide();
    tracker.screen(inbox);
    tracker.screen(todo);
    expect(sent).toEqual([]);
    pass(6 * MIN);
    show();
    tracker.back(true);
    expect(sent).toEqual(["todo"]);
  });

  it("màn đổi sang loại không báo khi đang ẩn thì không còn nợ", () => {
    const { tracker, sent, hide, show } = setup();
    hide();
    tracker.screen(todo);
    tracker.screen(null);
    show();
    expect(sent).toEqual([]);
  });

  it("quay lại từ 5 phút tính từ mốc rời sớm nhất; visible rồi focus chỉ một lượt", () => {
    const { tracker, sent, show, hide, pass } = setup();
    tracker.screen(todo);
    pass(10 * MIN);
    hide();
    pass(MIN);
    show();
    hide();
    pass(5 * MIN - 1);
    show();
    expect(sent).toEqual(["todo"]);
    tracker.away();
    pass(3 * MIN);
    hide();
    pass(2 * MIN);
    show();
    tracker.back(true);
    expect(sent).toEqual(["todo", "todo"]);
  });

  it("hiện mà chưa được chọn: chọn cửa sổ ngay sau đó không tính đôi, chọn sau 5 phút thì tính", () => {
    const { tracker, sent, show, hide, pass } = setup();
    tracker.screen(todo);
    hide();
    pass(6 * MIN);
    show(false);
    tracker.back(true);
    expect(sent).toEqual(["todo", "todo"]);
    hide();
    pass(MIN);
    show(false);
    pass(5 * MIN);
    tracker.back(true);
    expect(sent).toEqual(["todo", "todo", "todo"]);
  });

  it("màn không báo thì quay lại cũng không báo", () => {
    const { tracker, sent, show, hide, pass } = setup();
    tracker.screen(todo);
    tracker.screen(null);
    hide();
    pass(6 * MIN);
    show();
    expect(sent).toEqual(["todo"]);
  });
});
