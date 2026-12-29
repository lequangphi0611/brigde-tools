import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftDayDto, DraftDayPayload, DraftEntryDto, SaveDraftOutcome } from "./api.ts";
import { isDirty } from "./board-logic.ts";
import { createDraftSession, IDLE_SAVE_MS, SAVING_SHOWN_AFTER_MS } from "./draft-session.ts";

const DATE = "2026-12-29";
const entry = (id: number, logTicket: string | null, description: string, durationMinutes: number | null = 60): DraftEntryDto => ({
  id,
  date: DATE,
  logTicket,
  workRef: null,
  durationMinutes,
  description,
  ticketSource: "user",
  fromAi: true,
});
const DAY: DraftDayDto = { date: DATE, today: DATE, version: 1, entries: [entry(1, "SM-1", "a"), entry(2, "SM-2", "b")] };

/** `put` giả giữ từng request; `ok()` trả đúng thứ đã gửi như server (cắt khoảng trắng, viết hoa mã, id mới). */
function setup() {
  const puts: Array<{ payload: DraftDayPayload; reply: (o: SaveDraftOutcome) => Promise<void>; ok: () => Promise<void> }> = [];
  let nextId = 3;
  const session = createDraftSession({
    put: (_date, payload) =>
      new Promise((resolve) => {
        const reply = async (o: SaveDraftOutcome) => {
          resolve(o);
          await vi.advanceTimersByTimeAsync(0);
        };
        puts.push({
          payload,
          reply,
          ok: () =>
            reply({
              kind: "ok",
              changed: true,
              day: {
                ...DAY,
                version: payload.baseVersion + 1,
                entries: payload.entries.map((e) => entry(e.id ?? nextId++, e.logTicket?.trim().toUpperCase() ?? null, e.description.trim(), e.durationMinutes)),
              },
            }),
        });
      }),
    onSaved: () => {},
  });
  session.adopt(DAY);
  const state = () => session.get();
  return { session, puts, state };
}
const idle = () => vi.advanceTimersByTimeAsync(IDLE_SAVE_MS);

describe("tự lưu (201 D-8)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("ngừng gõ 1,5 giây mới lưu; còn gõ thì chưa", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "a1");
    await vi.advanceTimersByTimeAsync(IDLE_SAVE_MS - 1);
    session.edit("e1", "description", "a12");
    await vi.advanceTimersByTimeAsync(IDLE_SAVE_MS - 1);
    expect(puts).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(puts.map((p) => p.payload.entries[0]!.description)).toEqual(["a12"]);
  });

  it("mỗi lúc một request; lần sau dùng phiên bản mới; chữ đang gõ không đổi; dòng mở giữ khoá", async () => {
    const { session, puts, state } = setup();
    session.add();
    const key = state().openKey!;
    session.edit(key, "description", "mới");
    await idle();
    session.edit(key, "description", "mới nữa ");
    await idle();
    expect(puts).toHaveLength(1);
    await puts[0]!.ok();
    expect(puts).toHaveLength(2);
    expect(puts[1]!.payload.baseVersion).toBe(2);
    expect(puts[1]!.payload.entries.map((e) => e.id)).toEqual([1, 2, 3]);
    await puts[1]!.ok();
    expect(state().openKey).toBe(key);
    expect(state().board.rows[2]).toMatchObject({ key, id: 3, description: "mới nữa " });
    expect(isDirty(state().board)).toBe(false);
  });

  it("đang đứng trong ô mã thì chưa lưu; rời ô thì lưu", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    session.focusTicket("e1");
    await idle();
    expect(puts).toHaveLength(0);
    session.edit("e1", "ticket", "SM-12");
    await idle();
    expect(puts).toHaveLength(0);
    session.blurTicket();
    await vi.advanceTimersByTimeAsync(0);
    expect(puts.map((p) => p.payload.entries[0]!.logTicket)).toEqual(["SM-12"]);
  });

  it("rời ô mã mà mã không đổi, không có gì đang hoãn: không lưu sớm", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.focusTicket("e1");
    session.blurTicket();
    session.edit("e1", "description", "x");
    await vi.advanceTimersByTimeAsync(0);
    expect(puts).toHaveLength(0);
    await idle();
    expect(puts).toHaveLength(1);
  });

  it("đóng dòng, mở dòng khác, xoá: lưu ngay; dòng mới còn trống thì bỏ", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    session.toggle("e2");
    expect(puts).toHaveLength(1);
    await puts[0]!.ok();
    session.add();
    session.close();
    expect(state().board.rows).toHaveLength(2);
    expect(puts).toHaveLength(1);
    session.remove("e1");
    expect(puts[1]!.payload.entries.map((e) => e.id)).toEqual([2]);
  });

  it("chỉ hiện Đang lưu sau 400ms, có nút đang đợi thì hiện ngay", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    expect([state().saving, state().slow]).toEqual([true, false]);
    await vi.advanceTimersByTimeAsync(SAVING_SHOWN_AFTER_MS);
    expect(state().slow).toBe(true);
    await puts[0]!.ok();
    expect([state().saving, state().slow, state().savedAt !== null]).toEqual([false, false, true]);
  });

  it("ô sai: không gửi, nói dòng nào; sửa đúng thì tự lưu lại và báo đã lưu được", async () => {
    const { session, puts, state } = setup();
    session.toggle("e2");
    session.edit("e2", "duration", "abc");
    await idle();
    expect(puts).toHaveLength(0);
    expect(state().failure).toMatchObject({ kind: "problem", problem: { no: 2, what: "duration" } });
    session.edit("e2", "duration", "45m");
    expect(state().failure).toBeNull();
    await idle();
    await puts[0]!.ok();
    expect(state().announce).toMatchObject({ kind: "recovered" });
  });

  it("server từ chối một ô: không gửi lại khi chưa sửa ô đó", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "ticket", "abc");
    session.close();
    await puts[0]!.reply({ kind: "invalid_draft", issues: [{ path: "entries.0.logTicket", code: "invalid_ticket" }] });
    expect(state().failure).toMatchObject({ problem: { no: 1, what: "ticket" } });
    session.toggle("e2");
    session.close();
    expect(puts).toHaveLength(1);
  });

  it("app không phản hồi: chữ còn nguyên, thử lại gửi lại; gặp 409 thì dừng hẳn", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    await puts[0]!.reply({ kind: "app_error" });
    expect(state().failure).toEqual({ kind: "app", want: null });
    expect(state().board.rows[0]!.description).toBe("x");
    session.retry();
    await puts[1]!.reply({ kind: "version_conflict", version: 2 });
    expect(state().board.conflict).toEqual({ version: 2 });
    session.edit("e1", "description", "xy");
    await idle();
    session.close();
    expect(puts).toHaveLength(2);
  });

  it("đang chờ AI thì hoãn; hết chờ thì lưu tiếp", async () => {
    const { session, puts } = setup();
    session.setChatPending(true);
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    session.close();
    expect(puts).toHaveLength(0);
    session.setChatPending(false);
    expect(puts).toHaveLength(1);
  });

  it("flush: đợi request đang chạy rồi lưu phần còn lại; bấm hai lần chỉ một lần được làm tiếp", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    session.edit("e1", "description", "xy");
    const first = session.flush("log");
    expect(state()).toMatchObject({ want: "log", slow: true });
    await expect(session.flush("log")).resolves.toBe(false);
    await puts[0]!.ok();
    await puts[1]!.ok();
    await expect(first).resolves.toBe(true);
    expect(state()).toMatchObject({ want: null, undo: null });
  });

  it("flush không được: nói Chưa log, mở dòng sai và focus đúng ô", async () => {
    const { session, puts, state } = setup();
    session.toggle("e2");
    session.edit("e2", "duration", "abc");
    session.close();
    await expect(session.flush("log")).resolves.toBe(false);
    expect(puts).toHaveLength(0);
    expect(state().openKey).toBe("e2");
    expect(state().failure).toMatchObject({ want: "log" });
    expect(state().focus?.target).toEqual({ key: "e2", field: "duration" });
  });

  it("hoàn tác sửa và xoá; sửa chỗ khác hay thêm dòng thì hết", async () => {
    const { session, puts, state } = setup();
    session.toggle("e2");
    session.edit("e2", "description", "đè");
    await idle();
    await puts[0]!.ok();
    session.close();
    expect(state().undo).toMatchObject({ kind: "edit", no: 2 });
    session.undo();
    expect(state().board.rows[1]!.description).toBe("b");
    await puts[1]!.ok();
    session.remove("e1");
    expect(state().announce).toMatchObject({ kind: "deleted", no: 1 });
    await puts[2]!.ok();
    session.undo();
    expect(puts[3]!.payload.entries.map((e) => [e.id, e.description])).toEqual([[null, "a"], [2, "b"]]);
    await puts[3]!.ok();
    session.remove("e2");
    session.add();
    expect(state().undo).toBeNull();
  });

  it("đọc lại lúc còn thay đổi thì không đè; sạch thì nhận bản mới, giữ dòng đang mở", async () => {
    const { session, state } = setup();
    session.toggle("e1");
    session.adopt({ ...DAY, version: 2, entries: [entry(1, "SM-1", "server")] });
    expect(state().board.rows.map((r) => r.description)).toEqual(["server"]);
    expect(state().openKey).toBe("e1");
    session.edit("e1", "description", "của tôi");
    session.adopt({ ...DAY, version: 3, entries: [] });
    expect(state().board.rows[0]!.description).toBe("của tôi");
  });

  it("trang gỡ thì không còn lần lưu nào", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    session.stop();
    await idle();
    expect(puts).toHaveLength(0);
  });
});
