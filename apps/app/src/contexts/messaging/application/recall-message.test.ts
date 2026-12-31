import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { MessageLevel } from "../domain/message.ts";
import type { Person } from "../domain/recipients.ts";
import { SqliteMessageRepository } from "../infrastructure/sqlite-message-repository.ts";
import { INBOX_LATEST, MyMessages } from "./my-messages.ts";
import { RecallMessage } from "./recall-message.ts";
import { SentMessages } from "./sent-messages.ts";

const person = (userId: number, username: string, rest: Partial<Person> = {}): Person => ({ userId, username, tools: [], isAdmin: false, locked: false, ...rest });
const BOSS = 1;
const AN = 2;
const BINH = 3;
const BOSS_TWO = 5;
const RECALLED_AT = "2026-12-30T10:00:00.000Z";

let db: Database;
let people: Person[];
let messages: SqliteMessageRepository;
let clock: ControllableClock;
let signals: { topics: readonly string[]; userId: number | undefined; inTransaction: boolean }[];
let recall: RecallMessage;
let mine: MyMessages;
let sent: SentMessages;

const add = (level: MessageLevel, to: number[] = [AN, BINH]): number =>
  messages.add({ sentBy: BOSS, sentAt: "2026-12-30T09:20:00.000Z", level, to: { kind: "people" }, body: `tin ${level}`, about: null }, to);
const inbox = (userId: number) => mine.list(userId).map((m) => m.id);

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  people = [person(BOSS, "chu-app", { isAdmin: true }), person(AN, "an"), person(BINH, "binh"), person(BOSS_TWO, "admin-hai", { isAdmin: true })];
  messages = new SqliteMessageRepository(db);
  clock = new ControllableClock();
  clock.set(RECALLED_AT);
  signals = [];
  const directory = { list: () => people };
  const unitOfWork = new SqliteUnitOfWork(db);
  const changeSignals = { signal: (topics: readonly string[], target?: { userId: number }) => void signals.push({ topics, userId: target?.userId, inTransaction: db.raw.isTransaction }) };
  recall = new RecallMessage({ messages, directory, unitOfWork, clock, signals: changeSignals });
  mine = new MyMessages({ messages, unitOfWork, signals: changeSignals });
  sent = new SentMessages({ messages, directory });
});

describe("RecallMessage (233)", () => {
  it("AC-1 tin biến mất với mọi người nhận, đã đọc hay chưa; tin khác không đổi", () => {
    const other = add("important");
    const wrong = add("important");
    mine.acknowledge(AN, wrong);
    recall.execute(BOSS, wrong);
    expect([inbox(AN), inbox(BINH)]).toEqual([[other], [other]]);
    for (const userId of [AN, BINH]) expect(mine.unread(userId)).toMatchObject({ count: 1, important: [{ id: other }] });
  });

  it("AC-1 tin Thông tin cũng vậy, và hết tin thì số chưa đọc về 0", () => {
    recall.execute(BOSS, add("info"));
    expect([inbox(AN), mine.unread(AN)]).toEqual([[], { count: 0, important: [] }]);
  });

  it("AC-1 tin đã thu hồi không chiếm chỗ trong 100 tin gần nhất", () => {
    const oldest = add("info", [AN]);
    mine.seen(AN, [oldest]);
    for (let i = 1; i < INBOX_LATEST; i++) add("info", [AN]);
    const wrong = add("info", [AN]);
    expect(inbox(AN)).not.toContain(oldest);
    recall.execute(BOSS, wrong);
    expect(inbox(AN)).toHaveLength(INBOX_LATEST);
    expect(inbox(AN)).toContain(oldest);
  });

  it("AC-2 mục Đã gửi giữ nội dung, ai thu hồi, lúc nào, và ai đã đọc; tin khác ghi là chưa thu hồi", () => {
    const wrong = add("important");
    const kept = add("info");
    mine.acknowledge(AN, wrong);
    const result = recall.execute(BOSS, wrong);
    const expected = { id: wrong, level: "important", body: "tin important", sentAt: "2026-12-30T09:20:00.000Z", sentBy: "chu-app", to: { kind: "people" }, recipients: 2, read: 1, recalled: { at: RECALLED_AT, by: "chu-app" }, about: null };
    expect(result).toEqual({ ok: true, message: expected });
    expect(sent.list(null).messages).toEqual([expect.objectContaining({ id: kept, recalled: null }), expected]);
    expect(sent.recipients(wrong)?.map((r) => [r.username, r.read])).toEqual([["an", true], ["binh", false]]);
  });

  it("AC-2 tài khoản người thu hồi không còn thì tên là null, giờ vẫn còn", () => {
    const wrong = add("info");
    recall.execute(BOSS_TWO, wrong);
    people = people.filter((p) => p.userId !== BOSS_TWO);
    expect(sent.list(null).messages[0]?.recalled).toEqual({ at: RECALLED_AT, by: null });
  });

  it("234 AC-4 tin kèm việc thôi được tính là đã báo; tin thường và tin trước mốc không có, mới nhất trước", () => {
    const about = { kind: "error", tool: "todo", code: "invalid_input" } as const;
    const tell = (sentAt: string) => messages.add({ sentBy: BOSS, sentAt, level: "info", to: { kind: "people" }, body: "x", about }, [AN, BINH]);
    add("info");
    tell("2026-12-30T08:59:59.999Z");
    const [first, second] = [tell("2026-12-30T09:00:00.000Z"), tell("2026-12-30T09:05:00.000Z")];
    const found = () => messages.aboutSince("2026-12-30T09:00:00.000Z");
    expect(found()).toEqual([
      { id: second, sentAt: "2026-12-30T09:05:00.000Z", sentBy: BOSS, about, recipientIds: [AN, BINH] },
      { id: first, sentAt: "2026-12-30T09:00:00.000Z", sentBy: BOSS, about, recipientIds: [AN, BINH] },
    ]);
    recall.execute(BOSS, second!);
    expect(found().map((m) => m.id)).toEqual([first]);
  });

  it("AC-3 admin khác thu hồi được, kể cả khi người gửi đã bị khoá; lần hai giữ người và giờ lần đầu, không báo lại", () => {
    const wrong = add("info");
    people = people.map((p) => (p.userId === BOSS ? { ...p, locked: true } : p));
    expect(recall.execute(BOSS_TWO, wrong)).toMatchObject({ ok: true, message: { recalled: { by: "admin-hai" } } });
    people = people.map((p) => ({ ...p, locked: false }));
    signals = [];
    clock.set("2026-12-30T11:00:00.000Z");
    expect(recall.execute(BOSS, wrong)).toMatchObject({ ok: true, message: { recalled: { at: RECALLED_AT, by: "admin-hai" } } });
    expect(signals).toEqual([]);
  });

  it("AC-4 đọc tin vừa bị thu hồi: Đã hiểu vẫn thành công, nhưng không ai thành đã đọc và không phát tín hiệu; người ngoài vẫn không thấy tin", () => {
    const [important, info] = [add("important", [AN]), add("info", [AN])];
    for (const id of [important, info]) recall.execute(BOSS, id);
    signals = [];
    expect(mine.acknowledge(AN, important)).toBe(true);
    mine.seen(AN, [important, info]);
    expect(sent.list(null).messages.map((m) => m.read)).toEqual([0, 0]);
    expect(signals).toEqual([]);
    expect(mine.acknowledge(BINH, important)).toBe(false);
  });

  it("AC-5 người gọi không phải admin, bị khoá hay không còn → actor_not_admin; tin không có → message_not_found; không gì đổi", () => {
    const wrong = add("info");
    people = people.map((p) => (p.userId === BOSS_TWO ? { ...p, locked: true } : p));
    for (const actor of [AN, BOSS_TWO, 99]) expect(recall.execute(actor, wrong)).toEqual({ ok: false, error: "actor_not_admin" });
    expect(recall.execute(BOSS, 99)).toEqual({ ok: false, error: "message_not_found" });
    expect(inbox(AN)).toEqual([wrong]);
    expect(signals).toEqual([]);
  });

  it("AC-6 báo từng người nhận sau transaction, kể cả người đã đọc; không báo ai khác", () => {
    const wrong = add("important");
    mine.acknowledge(AN, wrong);
    signals = [];
    recall.execute(BOSS, wrong);
    expect(signals).toEqual([AN, BINH].map((userId) => ({ topics: ["app.messages"], userId, inTransaction: false })));
  });
});
