import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftDayDto, DraftDayPayload, DraftEntryDto, SaveDraftOutcome } from "./api.ts";
import type { AppRun } from "../auto-log/index.ts";
import { boardReducer, isDirty } from "./board-logic.ts";
import { BATCH_RETRY_MS, createDraftSession, hasUnsaved, IDLE_SAVE_MS, SAVE_TIMEOUT_MS, SAVING_SHOWN_AFTER_MS } from "./draft-session.ts";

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
  /** Bản mà `GET /drafts` sẽ trả (dùng khi 409 sau lần mất phản hồi). */
  const server: { day: DraftDayDto | null; reads: number; run: AppRun } = { day: null, reads: 0, run: null };
  const session = createDraftSession({
    read: async () => {
      server.reads += 1;
      return server.day;
    },
    put: (_date, payload, signal) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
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
    appRun: async () => server.run,
  });
  session.adopt(DAY);
  const state = () => session.get();
  return { session, puts, state, server };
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

/** Bản trên app sau khi đã ghi đúng `payload` (mô phỏng chuẩn hoá của server). */
const written = (payload: DraftDayPayload, firstNewId = 3): DraftDayDto => {
  let next = firstNewId;
  return {
    ...DAY,
    version: payload.baseVersion + 1,
    entries: payload.entries.map((e) => entry(e.id ?? next++, e.logTicket?.trim().toUpperCase() || null, e.description.trim(), e.durationMinutes)),
  };
};
const NEXT_DAY: DraftDayDto = { date: "2026-12-28", today: DATE, version: 4, entries: [{ ...entry(9, "SM-9", "z"), date: "2026-12-28" }] };

describe("thay đổi trong lúc PUT đang bay", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("hoàn tác về bản gốc: vẫn lưu lại sau khi PUT xong", async () => {
    const { session, puts, state } = setup();
    session.toggle("e2");
    session.edit("e2", "description", "đè");
    session.close();
    expect(puts).toHaveLength(1);
    session.undo();
    expect(isDirty(state().board)).toBe(false);
    expect(hasUnsaved(state())).toBe(true);
    await puts[0]!.ok();
    expect(puts[1]!.payload.entries.map((e) => e.description)).toEqual(["a", "b"]);
    await puts[1]!.ok();
    expect(hasUnsaved(state())).toBe(false);
  });

  it("thêm dòng rồi xoá lúc bay: xoá được gửi", async () => {
    const { session, puts, state } = setup();
    session.add();
    const key = state().openKey!;
    session.edit(key, "description", "mới");
    await idle();
    session.remove(key);
    await puts[0]!.ok();
    expect(puts[1]!.payload.entries.map((e) => e.id)).toEqual([1, 2]);
  });

  it("đổi ngày lúc PUT ngày cũ còn bay: sửa ở ngày mới vẫn được lưu", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    session.adopt(NEXT_DAY);
    session.toggle("e9");
    session.edit("e9", "description", "ngày mới");
    await idle();
    expect(puts).toHaveLength(1);
    await puts[0]!.ok();
    expect(puts[1]!.payload).toMatchObject({ baseVersion: 4, entries: [{ id: 9, description: "ngày mới" }] });
    expect(state().board.date).toBe(NEXT_DAY.date);
  });

  it("flush khi đã hoàn tác lúc bay thì đợi cả lần lưu lại", async () => {
    const { session, puts } = setup();
    session.toggle("e2");
    session.edit("e2", "description", "đè");
    session.close();
    session.undo();
    let done: boolean | null = null;
    void session.flush(null, false).then((v) => (done = v));
    await puts[0]!.ok();
    expect(done).toBeNull();
    await puts[1]!.ok();
    expect(done).toBe(true);
  });
});

describe("hạn chờ và mất phản hồi", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("PUT không trả lời: quá hạn thì huỷ, nói app không phản hồi, thử lại được", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    const flushed = session.flush("log");
    await vi.advanceTimersByTimeAsync(SAVE_TIMEOUT_MS);
    await expect(flushed).resolves.toBe(false);
    expect(state()).toMatchObject({ saving: false, failure: { kind: "app" } });
    session.retry();
    expect(puts).toHaveLength(2);
  });

  /** Lần 1 đã ghi nhưng mất phản hồi; người dùng gõ thêm; lần 2 nhận 409. */
  async function lost() {
    const s = setup();
    s.session.add();
    const key = s.state().openKey!;
    s.session.edit(key, "description", "mới ");
    await idle();
    await s.puts[0]!.reply({ kind: "app_error" });
    s.session.edit(key, "description", "mới thêm");
    return { ...s, key };
  }

  it("409 ngay sau app_error, app đã có đúng bản đã gửi: nhận id và phiên bản rồi lưu tiếp", async () => {
    const { session, puts, state, server, key } = await lost();
    server.day = written(puts[0]!.payload);
    await idle();
    await puts[1]!.reply({ kind: "version_conflict", version: 2 });
    expect(state().board.conflict).toBeNull();
    expect(puts[2]!.payload).toMatchObject({ baseVersion: 2, entries: [{ id: 1 }, { id: 2 }, { id: 3, description: "mới thêm" }] });
    await puts[2]!.ok();
    expect(state().board.rows[2]).toMatchObject({ key, id: 3 });
    expect(hasUnsaved(state())).toBe(false);
    expect(state().failure).toBeNull();
    expect(session.get().announce).toMatchObject({ kind: "recovered" });
  });

  it("nội dung trên app khác bản đã gửi, hay đọc hỏng: báo xung đột, không ghi đè", async () => {
    for (const change of ["other", "extra", "broken"] as const) {
      const { puts, state, server } = await lost();
      const day = written(puts[0]!.payload);
      if (change === "other") server.day = { ...day, entries: day.entries.map((e, i) => (i === 0 ? { ...e, description: "nơi khác" } : e)) };
      if (change === "extra") server.day = { ...day, entries: [...day.entries, entry(8, "SM-8", "nơi khác")] };
      await idle();
      await puts[1]!.reply({ kind: "version_conflict", version: 2 });
      expect(state().board.conflict).toEqual({ version: 2 });
      expect(puts).toHaveLength(2);
    }
  });

  it("mất phản hồi, hoàn tác cũng chưa gửi được: bản đọc lại không xoá lần hoàn tác", async () => {
    const { session, puts, state, server } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    session.close();
    await puts[0]!.reply({ kind: "app_error" });
    session.undo();
    await puts[1]!.reply({ kind: "app_error" });
    server.day = written(puts[0]!.payload);
    session.adopt(server.day);
    expect(state().board.rows[0]!.description).toBe("a");
    expect(hasUnsaved(state())).toBe(true);
    session.retry();
    expect(state().alert).toBeNull();
    await puts[2]!.reply({ kind: "version_conflict", version: 2 });
    expect(puts[3]!.payload).toMatchObject({ baseVersion: 2, entries: [{ id: 1, description: "a" }, { id: 2 }] });
    await puts[3]!.ok();
    expect(hasUnsaved(state())).toBe(false);
  });

  it("409 không đi sau app_error thì không đọc lại", async () => {
    const { session, puts, state, server } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    await puts[0]!.reply({ kind: "version_conflict", version: 2 });
    expect(server.reads).toBe(0);
    expect(state().board.conflict).toEqual({ version: 2 });
  });

  it("sau app_error mà form về bản gốc thì vẫn chưa coi là đã lưu: gửi lại", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    await idle();
    await puts[0]!.reply({ kind: "app_error" });
    session.edit("e1", "description", "a");
    expect(hasUnsaved(state())).toBe(true);
    await idle();
    expect(puts).toHaveLength(2);
    await puts[1]!.ok();
    expect(hasUnsaved(state())).toBe(false);
  });
});

describe("Hoàn tác và dòng đang mở", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("AI đổi nháp: Hoàn tác không đưa về bản trước đó; dòng đang mở biến mất thì bỏ mốc", async () => {
    const { session, state } = setup();
    session.toggle("e1");
    session.adopt({ ...DAY, version: 2, entries: [entry(1, "SM-1", "AI viết"), entry(2, "SM-2", "b")] });
    session.close();
    expect(state().undo).toBeNull();
    session.toggle("e2");
    session.focusTicket("e2");
    session.adopt({ ...DAY, version: 3, entries: [entry(1, "SM-1", "AI viết")] });
    expect(state().openKey).toBeNull();
    session.edit("e1", "description", "x");
    await idle();
    expect(state().saving).toBe(true);
  });

  it.each(["xoá dòng khác", "xoá rồi lấy lại dòng khác"])("sau khi %s, Hoàn tác sửa không bỏ mã đã lưu trước đó", async (what) => {
    const { session, puts, state } = setup();
    session.toggle("e2");
    session.focusTicket("e2");
    session.edit("e2", "ticket", "SM-7");
    session.blurTicket();
    await idle();
    await puts[0]!.ok();
    session.remove("e1");
    await puts[1]!.ok();
    if (what === "xoá rồi lấy lại dòng khác") {
      session.undo();
      await puts[2]!.ok();
    }
    session.edit("e2", "duration", "45n");
    session.close();
    expect(state().undo).toMatchObject({ kind: "edit" });
    session.undo();
    expect(state().board.rows.find((r) => r.key === "e2")).toMatchObject({ ticket: "SM-7", duration: "1h" });
  });

  it("sau Log, mốc Hoàn tác tính từ lúc đó", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x");
    const flushed = session.flush("log");
    await puts[0]!.ok();
    await flushed;
    session.close();
    expect(state().undo).toBeNull();
  });
});

describe("ô mã ticket", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("mã gõ dở chưa lưu vẫn tính là còn thay đổi (tải lại trang thì trình duyệt hỏi)", () => {
    const { session, state } = setup();
    session.toggle("e1");
    session.focusTicket("e1");
    session.edit("e1", "ticket", "SM-12");
    expect(hasUnsaved(state())).toBe(true);
  });

  it("sửa giờ rồi gõ-xoá một ký tự ở ô mã trong 1,5s: rời ô vẫn lưu", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.edit("e1", "duration", "2h");
    session.focusTicket("e1");
    session.edit("e1", "ticket", "SM-12");
    session.edit("e1", "ticket", "SM-1");
    session.blurTicket();
    await vi.advanceTimersByTimeAsync(0);
    expect(puts).toHaveLength(1);
  });

  it("chat bảo log khi đang gõ dở mã: đợi rời ô mới lưu và làm tiếp", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.focusTicket("e1");
    session.edit("e1", "ticket", "SM-1");
    session.edit("e1", "ticket", "SM-12");
    let done: boolean | null = null;
    void session.flush("log", true, true).then((v) => (done = v));
    await idle();
    expect([puts.length, done, state().want]).toEqual([0, null, null]);
    session.blurTicket();
    await vi.advanceTimersByTimeAsync(0);
    expect(puts.map((p) => p.payload.entries[0]!.logTicket)).toEqual(["SM-12"]);
    await puts[0]!.ok();
    expect(done).toBe(true);
    expect(puts).toHaveLength(1);
  });

  it("đang đợi rời ô: rời trang không bị kẹt; đứng trong ô mà mã không đổi thì không đợi", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.focusTicket("e1");
    await expect(session.flush("log", true, true)).resolves.toBe(true);
    session.edit("e1", "ticket", "SM-12");
    void session.flush("log", true, true);
    const leaving = session.flush(null, false);
    await puts[0]!.ok();
    await expect(leaving).resolves.toBe(true);
  });
});

describe("lỗi server về muộn", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("ô đã đổi so với bản đã gửi thì bỏ lỗi và lưu lại", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "x".repeat(10));
    await idle();
    session.edit("e1", "description", "ngắn");
    await puts[0]!.reply({ kind: "invalid_draft", issues: [{ path: "entries.0.description", code: "too_long" }] });
    expect(state().failure).toBeNull();
    expect(state().board.issues).toEqual([]);
    await idle();
    expect(puts[1]!.payload.entries[0]!.description).toBe("ngắn");
  });

  it("flush gặp lỗi cũ thì gửi tiếp bản mới rồi mới xong", async () => {
    const { session, puts } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "dài");
    const flushed = session.flush("log");
    session.edit("e1", "description", "ngắn");
    await puts[0]!.reply({ kind: "invalid_draft", issues: [{ path: "entries.0.description", code: "too_long" }] });
    await puts[1]!.ok();
    await expect(flushed).resolves.toBe(true);
  });
});

describe("câu cho trình đọc màn hình khi không lưu được", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("giữ nguyên khi còn gõ; chỉ bỏ sau khi lưu được", async () => {
    const { session, puts, state } = setup();
    session.toggle("e2");
    session.edit("e2", "duration", "abc");
    await idle();
    const said = state().alert;
    expect(said).not.toBeNull();
    session.edit("e2", "duration", "abcd");
    expect(state().alert).toBe(said);
    session.edit("e2", "duration", "45m");
    await idle();
    expect(state().alert).toBe(said);
    await puts[0]!.ok();
    expect(state().alert).toBeNull();
  });
});

describe("hoàn tác xoá dòng đang giữ (205)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("lần lưu sau hoàn tác gửi dòng mới kèm dấu giữ và chưa rõ", async () => {
    const { session, puts } = setup();
    session.adopt({ ...DAY, version: 2, entries: [{ ...DAY.entries[0]!, held: true, uncertain: true }, DAY.entries[1]!] });
    session.remove("e1");
    await puts[0]!.ok();
    session.undo();
    await vi.advanceTimersByTimeAsync(0);
    expect(puts[1]!.payload.entries[0]).toMatchObject({ id: null, held: true, uncertain: true });
    expect(puts[1]!.payload.entries[1]).not.toHaveProperty("held");
  });
});

describe("giữ, bỏ giữ khi form còn chữ chưa lưu (205 AC-9)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const row = (state: ReturnType<typeof setup>["state"], id: number) => state().board.rows.find((r) => r.id === id)!;

  it("giữ lúc đang gõ, xoá, hoàn tác: dòng mới vẫn gửi dấu giữ", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "đang gõ");
    session.mark([1], true);
    expect(row(state, 1)).toMatchObject({ held: true, description: "đang gõ" });
    session.remove("e1");
    await puts[0]!.ok();
    session.undo();
    await puts[0]!.ok();
    expect(puts.at(-1)!.payload.entries[0]).toMatchObject({ id: null, held: true });
  });

  it("PUT gửi trước lúc giữ mà về sau không xoá dấu; bỏ giữ cũng vậy", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "a1");
    await idle();
    session.mark([1], true);
    await puts[0]!.ok();
    expect(row(state, 1).held).toBe(true);
    expect(state().board.base!.entries[0]!.held).toBe(true);

    session.edit("e1", "description", "a2");
    await idle();
    session.mark([1], false);
    await puts[1]!.reply({ kind: "ok", changed: true, day: { ...state().board.base!, version: 3, entries: state().board.base!.entries.map((e) => (e.id === 1 ? { ...e, description: "a2", held: true } : e)) } });
    expect(row(state, 1).held).toBe(false);
  });
});

describe("giữ còn đang bay thì dòng bị xoá (205 AC-9)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("dấu giữ về sau lúc xoá vẫn theo Hoàn tác", async () => {
    const { session, puts } = setup();
    session.remove("e1");
    await puts[0]!.ok();
    session.mark([1], true);
    session.undo();
    await puts.at(-1)!.ok();
    expect(puts.at(-1)!.payload.entries[0]).toMatchObject({ id: null, held: true });
  });
});

describe("app tự log lúc bảng mở (206)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const BATCH: SaveDraftOutcome = { kind: "batch_in_progress" };
  const CONFLICT: SaveDraftOutcome = { kind: "version_conflict", version: 2 };
  const after = (...entries: DraftEntryDto[]): DraftDayDto => ({ ...DAY, version: 2, entries });

  const ran = (loggedLines: number, version = 2): AppRun => ({ run: "done:x", version, loggedLines });

  /** Người dùng đang sửa dòng 2 và vừa thêm một dòng thì app log. */
  async function editing() {
    const h = setup();
    h.session.noteAppRun(DATE, null);
    h.session.add();
    const added = h.state().openKey!;
    h.session.edit(added, "description", "thêm");
    h.session.toggle("e2");
    h.session.edit("e2", "description", "b đang sửa");
    await idle();
    return { ...h, added };
  }

  it("tự lưu gặp app đang log: không báo lỗi, giữ chữ, đợi rồi lưu lại", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "a1");
    await idle();
    await puts[0]!.reply(BATCH);
    expect(state()).toMatchObject({ failure: null, alert: null, waitingBatch: true });
    expect(state().board.rows[0]!.description).toBe("a1");
    await vi.advanceTimersByTimeAsync(BATCH_RETRY_MS);
    expect(puts).toHaveLength(2);
    await puts[1]!.ok();
    expect(state().waitingBatch).toBe(false);
    expect(hasUnsaved(state())).toBe(false);
  });

  it("bấm Log lúc app đang log thì nói; giữ dòng (quiet) thì không", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "a1");
    const quiet = session.flush(null, true, false, true);
    await puts[0]!.reply(BATCH);
    await expect(quiet).resolves.toBe(false);
    expect(state()).toMatchObject({ failure: null, waitingBatch: true });
    const loud = session.flush("log");
    await puts[1]!.reply(BATCH);
    await expect(loud).resolves.toBe(false);
    expect(state().failure).toEqual({ kind: "batch", want: "log" });
  });

  it("409 do app vừa log: bỏ dòng đã log, giữ dòng vừa thêm và chữ đang sửa, không xung đột", async () => {
    const { puts, state, server, added } = await editing();
    server.run = ran(1);
    server.day = after(entry(2, "SM-2", "b"));
    await puts[0]!.reply(CONFLICT);
    expect(state().board.conflict).toBeNull();
    expect(state().board.rows.map((r) => [r.key, r.description])).toEqual([["e2", "b đang sửa"], [added, "thêm"]]);
    expect(puts[1]!.payload).toMatchObject({ baseVersion: 2, entries: [{ id: 2, description: "b đang sửa" }, { id: null, description: "thêm" }] });
  });

  it("dòng đã log mà đang sửa dở: bỏ đi, không gửi lại thành dòng mới", async () => {
    const { puts, state, server } = await editing();
    server.run = ran(1);
    server.day = after(entry(1, "SM-1", "a"));
    await puts[0]!.reply(CONFLICT);
    expect(state().openKey).toBeNull();
    expect(puts[1]!.payload.entries.map((e) => [e.id, e.description])).toEqual([[1, "a"], [null, "thêm"]]);
  });

  it("dòng xoá rồi Hoàn tác mà app đã log: không gửi lại thành dòng mới", async () => {
    const { session, puts, server } = setup();
    session.noteAppRun(DATE, null);
    session.remove("e1");
    session.undo();
    server.run = ran(1);
    server.day = after(entry(2, "SM-2", "b"));
    await puts[0]!.reply(CONFLICT);
    expect(puts).toHaveLength(1);
    expect(session.get().board.rows.map((r) => r.id)).toEqual([2]);
    expect(session.get().undo).toBeNull();
  });

  it("app không log thêm lần nào từ lúc mở: vẫn là xung đột", async () => {
    const { puts, state, server } = await editing();
    server.day = after(entry(2, "SM-2", "b"));
    await puts[0]!.reply(CONFLICT);
    expect(state().board.conflict).toEqual({ version: 2 });
  });

  it("app vừa log nhưng nơi khác cũng sửa nội dung: vẫn là xung đột", async () => {
    const { puts, state, server } = await editing();
    server.run = ran(1);
    server.day = after(entry(2, "SM-2", "tab khác sửa"));
    await puts[0]!.reply(CONFLICT);
    expect(state().board.conflict).toEqual({ version: 2 });
  });

  describe("207 hoàn tác ở nơi khác trả dòng về nháp", () => {
    const back = (id: number, description: string, held = true): DraftEntryDto => ({ ...entry(id, "SM-1", description), ...(held ? { held: true as const } : {}) });

    it("server chỉ thêm dòng đang giữ ở cuối: thêm vào form, giữ chữ đang gõ rồi lưu lại, không xung đột", async () => {
      const { puts, state, server, added } = await editing();
      server.run = ran(1);
      server.day = { ...DAY, version: 2, entries: [...DAY.entries, back(9, "trả về")] };
      await puts[0]!.reply(CONFLICT);
      expect(state().board.conflict).toBeNull();
      expect(state().board.rows.map((r) => [r.key, r.description, r.held === true])).toEqual([["e1", "a", false], ["e2", "b đang sửa", false], ["e9", "trả về", true], [added, "thêm", false]]);
      expect(puts[1]!.payload).toMatchObject({ baseVersion: 2, entries: [{ id: 1 }, { id: 2, description: "b đang sửa" }, { id: 9 }, { id: null, description: "thêm" }] });
    });

    it.each([
      ["dòng cũ cũng bị sửa", [entry(1, "SM-1", "tab khác sửa"), entry(2, "SM-2", "b"), back(9, "x")]],
      ["dòng cũ bị bớt", [entry(2, "SM-2", "b"), back(9, "x")]],
      ["dòng thêm không ở trạng thái giữ (chat, tab khác gõ)", [...DAY.entries, back(9, "x", false)]],
      ["không thêm dòng nào", [...DAY.entries]],
      ["dòng cũ mất dấu chưa rõ hay đổi dấu giữ", [entry(1, "SM-1", "a"), { ...entry(2, "SM-2", "b"), held: true as const }, back(9, "x")]],
      ["dòng cũ vừa mang dấu chưa rõ", [entry(1, "SM-1", "a"), { ...entry(2, "SM-2", "b"), uncertain: true as const }, back(9, "x")]],
    ])("%s: vẫn là xung đột", async (_what, entries) => {
      const { puts, state, server } = await editing();
      server.run = ran(1);
      server.day = { ...DAY, version: 2, entries };
      await puts[0]!.reply(CONFLICT);
      expect(state().board.conflict).toEqual({ version: 2 });
    });
  });

  it("207 xoá dòng chưa rõ ở tab này trong khi nơi khác hoàn tác đã bỏ dấu và trả thêm dòng: xung đột, không gửi lại", async () => {
    const { session, puts, state, server } = setup();
    session.noteAppRun(DATE, null);
    const unsure = { ...entry(9, "SM-2", "MEETING"), held: true as const, uncertain: true as const };
    session.adopt({ ...DAY, version: 2, entries: [entry(8, "SM-1", "LOGIN"), unsure] });
    session.remove("e9");
    await idle();
    server.run = ran(3);
    server.day = { ...DAY, version: 3, entries: [entry(8, "SM-1", "LOGIN"), { ...entry(9, "SM-2", "MEETING"), held: true }, { ...entry(10, "SM-1", "REVIEW"), held: true }] };
    await puts[0]!.reply({ kind: "version_conflict", version: 3 });
    expect(state().board.conflict).toEqual({ version: 3 });
    expect(puts).toHaveLength(1);
  });

  it("207 có lần tự log nhưng dòng còn lại vừa mất dấu chưa rõ: xung đột, không gộp", async () => {
    const { session, puts, state, server } = setup();
    session.noteAppRun(DATE, null);
    session.adopt({ ...DAY, version: 2, entries: [entry(1, "SM-1", "a"), { ...entry(2, "SM-2", "b"), uncertain: true as const }] });
    session.remove("e2");
    await idle();
    server.run = ran(1, 3);
    server.day = { ...DAY, version: 3, entries: [entry(2, "SM-2", "b")] };
    await puts[0]!.reply({ kind: "version_conflict", version: 3 });
    expect(state().board.conflict).toEqual({ version: 3 });
    expect(puts).toHaveLength(1);
  });

  it("207 dòng trả về đứng sau mọi dòng cũ, không chen trước dòng mới nằm giữa bảng", async () => {
    const { session, puts, state, server } = setup();
    session.add();
    session.edit(state().openKey!, "description", "giữa");
    const [first, second, added] = state().board.rows;
    const board = { ...state().board, rows: [first!, added!, second!] };
    expect([puts.length, server.reads]).toEqual([0, 0]);
    const next = boardReducer(board, { type: "logged", day: { ...DAY, version: 2, entries: [...DAY.entries, { ...entry(9, "SM-1", "trả về"), held: true }] }, removed: [] });
    expect(next.rows.map((r) => r.description)).toEqual(["a", "giữa", "b", "trả về"]);
  });

  it("đã xác nhận chưa có: bỏ dấu, câu trả lời PUT gửi trước đó không dựng lại dấu", async () => {
    const { session, puts, state } = setup();
    session.adopt({ ...DAY, version: 2, entries: [{ ...entry(1, "SM-1", "a"), uncertain: true }, entry(2, "SM-2", "b")] });
    session.toggle("e2");
    session.edit("e2", "description", "b1");
    await idle();
    session.confirmed([1]);
    expect(state().board.rows[0]!.uncertain).toBe(false);
    await puts[0]!.reply({ kind: "ok", changed: true, day: { ...DAY, version: 3, entries: [{ ...entry(1, "SM-1", "a"), uncertain: true }, entry(2, "SM-2", "b1")] } });
    expect(state().board.rows[0]!.uncertain).toBe(false);
  });

  it("lần lưu mất phản hồi rồi app log: không coi là app log, không gửi lại dòng thành dòng mới", async () => {
    const { session, puts, state, server } = setup();
    session.add();
    session.edit(state().openKey!, "description", "N");
    session.close();
    await puts[0]!.reply({ kind: "app_error" });
    server.run = ran(2, 3);
    server.day = { ...DAY, version: 3, entries: [entry(2, "SM-2", "b")] };
    session.retry();
    await puts[1]!.reply({ kind: "version_conflict", version: 3 });
    expect(state().board.conflict).toEqual({ version: 3 });
    expect(puts).toHaveLength(2);
  });

  it("dòng Hoàn tác mà server còn (app không log nó): nhận lại id, dấu chưa rõ và giữ; chữ giữ nguyên", async () => {
    const { session, puts, state, server } = setup();
    session.remove("e1");
    await puts[0]!.reply(BATCH);
    session.undo();
    server.run = ran(1);
    server.day = after({ ...entry(1, "SM-1", "a"), uncertain: true, held: true, uncertainTicket: "SM-1" });
    await puts[1]!.reply(CONFLICT);
    expect(state().board.rows).toMatchObject([{ id: 1, description: "a", uncertain: true, held: true, uncertainTicket: "SM-1" }]);
    expect(puts.slice(2).flatMap((p) => p.payload.entries.map((e) => e.id))).not.toContain(null);
  });

  it("form đã nhận bản sau lần log: tab khác xoá dòng sau đó vẫn là xung đột", async () => {
    const { session, puts, state, server } = setup();
    session.adopt({ ...DAY, version: 2, entries: [entry(2, "SM-2", "b"), entry(4, "SM-4", "d")] });
    session.noteAppRun(DATE, ran(1));
    session.toggle("e2");
    session.edit("e2", "description", "b sửa");
    session.close();
    server.run = ran(1, 3);
    server.day = { ...DAY, version: 3, entries: [entry(4, "SM-4", "d")] };
    await puts[0]!.reply({ kind: "version_conflict", version: 3 });
    expect(state().board.conflict).toEqual({ version: 3 });
  });

  it("số dòng bị bớt không khớp lần log, hay lần chạy không log dòng nào: xung đột", async () => {
    for (const loggedLines of [0, 2]) {
      const { puts, state, server } = await editing();
      server.run = ran(loggedLines);
      server.day = after(entry(2, "SM-2", "b"));
      await puts[0]!.reply(CONFLICT);
      expect(state().board.conflict).toEqual({ version: 2 });
    }
  });

  it("từng thấy app đang chạy thì form có thể đã đọc giữa chừng: bớt ít hơn số đã log vẫn nhận", async () => {
    const { session, puts, state, server } = await editing();
    session.noteAppRun(DATE, "running");
    server.run = ran(3);
    server.day = after(entry(2, "SM-2", "b"));
    await puts[0]!.reply(CONFLICT);
    expect(state().board.conflict).toBeNull();
  });

  it("409 mà app còn đang chạy: chưa kết luận, đợi rồi lưu lại", async () => {
    const { puts, state, server } = await editing();
    server.run = "running";
    await puts[0]!.reply(CONFLICT);
    expect(state()).toMatchObject({ waitingBatch: true, failure: null });
    expect(state().board.conflict).toBeNull();
    await vi.advanceTimersByTimeAsync(BATCH_RETRY_MS);
    expect(puts).toHaveLength(2);
  });

  it("dòng đang sửa dở bị bỏ vì app đã log bản cũ thì nói một câu; gõ tiếp thì hết", async () => {
    const { session, puts, state, server } = await editing();
    server.run = ran(1);
    server.day = after(entry(1, "SM-1", "a"));
    await puts[0]!.reply(CONFLICT);
    expect(state().dropped).toBe(2);
    expect(state().announce).toMatchObject({ kind: "logged_old", no: 2 });
    session.add();
    expect(state().dropped).toBeNull();
  });

  it("dòng Hoàn tác (chưa có id) đang mở mà app đã log: đóng hẳn", async () => {
    const { session, puts, state, server } = setup();
    session.remove("e1");
    await puts[0]!.reply(BATCH);
    session.undo();
    session.toggle(state().board.rows[0]!.key);
    server.run = ran(1);
    server.day = after(entry(2, "SM-2", "b"));
    await puts[1]!.reply(CONFLICT);
    expect(state().openKey).toBeNull();
  });

  it("thoát sớm vì ô sai thì hạ cờ đợi app log", async () => {
    const { session, puts, state } = setup();
    session.toggle("e1");
    session.edit("e1", "description", "a1");
    const first = session.flush(null, true, false, true);
    await puts[0]!.reply(BATCH);
    await first;
    session.edit("e1", "duration", "abc");
    await expect(session.flush(null, true, false, true)).resolves.toBe(false);
    expect(state().waitingBatch).toBe(false);
  });
});
