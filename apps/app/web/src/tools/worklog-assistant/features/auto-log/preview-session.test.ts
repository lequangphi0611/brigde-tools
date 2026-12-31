import { describe, expect, it } from "vitest";
import type { AutoLogCheck, AutoLogPreviewDto } from "./api.ts";
import { createPreviewSession } from "./preview-session.ts";

const DATE = "2026-12-29";
const preview = (state: AutoLogPreviewDto["state"], version = 1): AutoLogPreviewDto => ({
  date: DATE,
  today: DATE,
  now: "2026-12-29T07:00:00Z",
  version,
  state,
  at: "2026-12-30T03:00:00Z",
  thresholdMinutes: 360,
  loggedMinutes: null,
  cleanMinutes: 0,
  missingMinutes: null,
  cleanLines: 0,
  totalLines: 1,
  lines: [],
});

function setup() {
  const calls: Array<{ date: string; check: AutoLogCheck; signal: AbortSignal; reply: (p: AutoLogPreviewDto | null) => Promise<void> }> = [];
  const session = createPreviewSession(
    (date, check, signal) =>
      new Promise((resolve) => {
        const reply = async (p: AutoLogPreviewDto | null) => {
          resolve(p);
          await new Promise((r) => setTimeout(r, 0));
        };
        calls.push({ date, check, signal, reply });
      }),
  );
  return { session, calls, checks: () => calls.map((c) => c.check) };
}

describe("thứ tự gọi nhìn trước (205 AC-7, AC-8)", () => {
  it("mở: không check; đọc Jira của bảng xong thì missing", async () => {
    const { session, calls, checks } = setup();
    session.open(DATE);
    await calls[0]!.reply(preview("unchecked"));
    expect(checks()).toEqual(["none"]);
    session.setSettled(true);
    session.setSettled(true);
    expect(checks()).toEqual(["none", "missing"]);
    await calls[1]!.reply(preview("ready"));
    expect(session.get()).toMatchObject({ check: "missing", pending: null, preview: { state: "ready" } });
  });

  it("lần không check trả unchecked khi đã đọc xong: gọi missing đúng một lần", async () => {
    const { session, calls, checks } = setup();
    session.open(DATE);
    session.setSettled(true);
    await calls[1]!.reply(preview("unchecked"));
    session.signal();
    await calls[2]!.reply(preview("unchecked"));
    expect(checks()).toEqual(["none", "missing", "none", "missing"]);
    await calls[3]!.reply(preview("unchecked"));
    expect(calls).toHaveLength(4);
    expect(session.get().check).toBe("missing");
  });

  it("lần mới huỷ lần đang chờ, giữ mức kiểm cao hơn, bỏ câu trả lời tới muộn", async () => {
    const { session, calls, checks } = setup();
    session.open(DATE);
    session.setSettled(true);
    session.signal();
    expect(checks()).toEqual(["none", "missing", "missing"]);
    expect([calls[0]!.signal.aborted, calls[1]!.signal.aborted, calls[2]!.signal.aborted]).toEqual([true, true, false]);
    await calls[2]!.reply(preview("all_held"));
    await calls[1]!.reply(preview("ready"));
    expect(session.get().preview!.state).toBe("all_held");
  });

  it("nháp lưu xong, giữ dòng thì missing; chưa đọc xong title thì để lần đọc xong lo", () => {
    const { session, checks } = setup();
    session.open(DATE);
    session.draft(1);
    session.draft(2);
    expect(checks()).toEqual(["none"]);
    session.setSettled(true);
    session.draft(3);
    session.changed();
    expect(checks()).toEqual(["none", "missing", "missing", "missing"]);
  });

  it("Kiểm lại là fresh; đọc hỏng thì báo lỗi và thử lại được; đổi ngày thì bỏ kết quả cũ", async () => {
    const { session, calls, checks } = setup();
    session.open(DATE);
    session.recheck();
    await calls[1]!.reply(null);
    expect(session.get()).toMatchObject({ failed: true, pending: null });
    session.retry();
    expect(checks()).toEqual(["none", "fresh", "none"]);
    session.open("2026-12-28");
    await calls[2]!.reply(preview("ready"));
    expect(session.get().preview).toBeNull();
    expect(calls[3]!.date).toBe("2026-12-28");
  });
});
