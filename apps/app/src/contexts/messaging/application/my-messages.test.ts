import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import type { MessageLevel } from "../domain/message.ts";
import { SqliteMessageRepository } from "../infrastructure/sqlite-message-repository.ts";
import { INBOX_LATEST, MyMessages } from "./my-messages.ts";

const ME = 2;
const OTHER = 3;
let messages: SqliteMessageRepository;
let signalled: (number | undefined)[];
let mine: MyMessages;
const add = (level: MessageLevel, to: number[] = [ME, OTHER]): number =>
  messages.add({ sentBy: 1, sentAt: "2026-12-30T09:20:00.000Z", level, to: { kind: "people" }, body: `tin ${level}`, about: null }, to);
const state = (userId = ME) => mine.list(userId).map((m) => [m.id, m.level, m.read]);

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  messages = new SqliteMessageRepository(db);
  signalled = [];
  mine = new MyMessages({ messages, unitOfWork: new SqliteUnitOfWork(db), signals: { signal: (_topics, target) => void signalled.push(target?.userId) } });
});

describe("MyMessages (223)", () => {
  it("AC-6 mở mục Tin nhắn chỉ đánh dấu tin Thông tin; tin quan trọng còn chưa đọc tới khi bấm Đã hiểu, rồi vẫn xem lại được", () => {
    const important = add("important");
    const info = add("info");
    expect(mine.unread(ME)).toMatchObject({ count: 2, important: [{ id: important, read: false }] });
    mine.seen(ME, [important, info]);
    expect(state()).toEqual([[info, "info", true], [important, "important", false]]);
    expect(mine.unread(ME)).toMatchObject({ count: 1, important: [{ id: important }] });
    expect(mine.acknowledge(ME, important)).toBe(true);
    expect(mine.unread(ME)).toEqual({ count: 0, important: [] });
    expect(state()).toEqual([[info, "info", true], [important, "important", true]]);
  });

  it("AC-6 đã bấm Đã hiểu thì tin quan trọng không quay lại thanh ngang, dù còn tin Thông tin chưa đọc", () => {
    const important = add("important");
    add("info");
    mine.acknowledge(ME, important);
    expect(mine.unread(ME)).toEqual({ count: 1, important: [] });
  });

  it("AC-6, AC-10 đánh dấu lại không đổi gì và không báo lại, nên trang gọi sau mỗi lần tải lại không tự kích mình", () => {
    const important = add("important");
    const info = add("info");
    mine.seen(ME, [info]);
    mine.acknowledge(ME, important);
    expect(signalled).toEqual([ME, ME]);
    mine.seen(ME, [info, important, 999]);
    expect(mine.acknowledge(ME, important)).toBe(true);
    expect(signalled).toEqual([ME, ME]);
  });

  it("AC-7 id tin của người khác: seen bỏ qua, acknowledge như không có; người kia không đổi", () => {
    const info = add("info", [OTHER]);
    const important = add("important", [OTHER]);
    mine.seen(ME, [info]);
    expect(mine.acknowledge(ME, important)).toBe(false);
    expect(mine.acknowledge(ME, 999)).toBe(false);
    expect(state(OTHER)).toEqual([[important, "important", false], [info, "info", false]]);
    expect(signalled).toEqual([]);
  });

  it("một người đọc không đánh dấu cho người khác cùng nhận tin đó", () => {
    const info = add("info");
    mine.seen(ME, [info]);
    expect(state(OTHER)).toEqual([[info, "info", false]]);
  });

  it("danh sách: 100 tin gần nhất, cộng mọi tin cũ hơn chưa đọc, nên số chưa đọc luôn khớp với thứ mở ra thấy được", () => {
    const oldRead = add("info");
    const oldUnread = add("info");
    mine.seen(ME, [oldRead]);
    for (let i = 0; i < INBOX_LATEST; i++) add("info");
    const ids = mine.list(ME).map((m) => m.id);
    expect(ids).toHaveLength(INBOX_LATEST + 1);
    expect(ids.at(-1)).toBe(oldUnread);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(mine.list(ME).filter((m) => !m.read)).toHaveLength(mine.unread(ME).count);
  });
});
