import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import type { MessageTarget, Person } from "../domain/recipients.ts";
import { SqliteMessageRepository } from "../infrastructure/sqlite-message-repository.ts";
import { ListAudiences, SendMessage, type SendMessageInput } from "./send-message.ts";
import { SENT_PAGE_SIZE, SentMessages } from "./sent-messages.ts";

const person = (userId: number, username: string, tools: string[], rest: Partial<Person> = {}): Person => ({ userId, username, tools, isAdmin: false, locked: false, ...rest });
const SENDER = 1;
const TOOLS = ["translator", "worklog-assistant", "todo"];

let db: Database;
let people: Person[];
let messages: SqliteMessageRepository;
let clock: ControllableClock;
let signals: { topics: readonly string[]; userId: number | undefined; inTransaction: boolean }[];
let send: SendMessage;
let sent: SentMessages;

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  people = [
    person(SENDER, "chu-app", [], { isAdmin: true }),
    person(2, "an", ["worklog-assistant"]),
    person(3, "binh", ["todo"]),
    person(4, "chi", ["worklog-assistant"], { locked: true }),
    person(5, "admin-hai", [], { isAdmin: true }),
    person(6, "chua-co-tool", []),
  ];
  messages = new SqliteMessageRepository(db);
  clock = new ControllableClock();
  clock.set("2026-12-30T09:20:00.000Z");
  signals = [];
  const directory = { list: () => people };
  const unitOfWork = new SqliteUnitOfWork(db);
  send = new SendMessage({
    messages, directory, tools: TOOLS, unitOfWork, clock,
    signals: { signal: (topics, target) => void signals.push({ topics, userId: target?.userId, inTransaction: db.raw.isTransaction }) },
  });
  sent = new SentMessages({ messages, directory });
});

const input = (to: MessageTarget, rest: Partial<SendMessageInput> = {}): SendMessageInput => ({ to, level: "info", body: "Jira đang lỗi", ...rest });
const recipientsOf = (result: ReturnType<SendMessage["execute"]>): number[] => {
  if (!result.ok) throw new Error(result.error);
  return messages.recipientsOf(result.message.id).map((r) => r.userId);
};
const nothingSent = () => expect(sent.list(null)).toEqual({ messages: [], hasMore: false });

describe("SendMessage (223)", () => {
  it("AC-1 gửi đích danh: đúng người, nội dung, mức, giờ; người khác không có tin", () => {
    const result = send.execute(SENDER, input({ kind: "people", userIds: [3, 2, 3] }, { body: "  Nhớ log giờ \r\n nhé " }));
    expect(result).toEqual({
      ok: true,
      skipped: [],
      message: { id: 1, level: "info", body: "Nhớ log giờ \n nhé", sentAt: "2026-12-30T09:20:00.000Z", sentBy: "chu-app", to: { kind: "people" }, recipients: 2, read: 0, recalled: null, about: null },
    });
    expect(recipientsOf(result)).toEqual([2, 3]);
    expect(messages.inbox(2, 100)).toEqual([{ id: 1, level: "info", body: "Nhớ log giờ \n nhé", sentAt: "2026-12-30T09:20:00.000Z", read: false }]);
    expect(messages.inbox(6, 100)).toEqual([]);
  });

  it("AC-2 theo tool: người được cấp tool và admin khác; không người gửi, không tài khoản khoá", () => {
    expect(recipientsOf(send.execute(SENDER, input({ kind: "tool", tool: "worklog-assistant" })))).toEqual([2, 5]);
  });

  it("AC-2 tất cả: kể cả người chưa có tool nào", () => {
    expect(recipientsOf(send.execute(SENDER, input({ kind: "everyone" })))).toEqual([2, 3, 5, 6]);
  });

  it("AC-3 đổi quyền sau khi gửi không đổi người nhận", () => {
    const result = send.execute(SENDER, input({ kind: "tool", tool: "worklog-assistant" }));
    people = people.map((p) => (p.userId === 2 ? { ...p, tools: [] } : p.userId === 3 ? { ...p, tools: ["worklog-assistant"] } : p));
    expect(recipientsOf(result)).toEqual([2, 5]);
    expect(sent.list(null).messages[0]).toMatchObject({ to: { kind: "tool", tool: "worklog-assistant" }, recipients: 2 });
    expect(messages.inbox(3, 100)).toEqual([]);
  });

  it("AC-4 bỏ qua chính mình, người bị khoá, id không có, kèm lý do", () => {
    const result = send.execute(SENDER, input({ kind: "people", userIds: [2, SENDER, 4, 99] }));
    expect(recipientsOf(result)).toEqual([2]);
    expect(result).toMatchObject({
      skipped: [
        { userId: SENDER, username: "chu-app", reason: "self" },
        { userId: 4, username: "chi", reason: "locked" },
        { userId: 99, username: null, reason: "not_found" },
      ],
    });
  });

  it("AC-4 không còn ai nhận → no_recipients, không tạo tin, không báo ai", () => {
    expect(send.execute(SENDER, input({ kind: "people", userIds: [SENDER, 4] }))).toEqual({ ok: false, error: "no_recipients" });
    people = people.filter((p) => !p.isAdmin || p.userId === SENDER);
    expect(send.execute(SENDER, input({ kind: "tool", tool: "translator" }))).toEqual({ ok: false, error: "no_recipients" });
    nothingSent();
    expect(signals).toEqual([]);
  });

  it("AC-5 nội dung trống, quá dài, tool lạ → lỗi, không tạo tin", () => {
    expect(send.execute(SENDER, input({ kind: "everyone" }, { body: " \n " }))).toEqual({ ok: false, error: "body_required" });
    expect(send.execute(SENDER, input({ kind: "everyone" }, { body: "a".repeat(1001) }))).toEqual({ ok: false, error: "body_too_long" });
    expect(send.execute(SENDER, input({ kind: "tool", tool: "slack-catchup" }))).toEqual({ ok: false, error: "unknown_tool" });
    nothingSent();
  });

  it("AC-9 người gửi vừa bị hạ quyền, bị khoá hoặc không còn → actor_not_admin", () => {
    for (const change of [{ isAdmin: false }, { locked: true }]) {
      people = people.map((p) => (p.userId === SENDER ? { ...p, isAdmin: true, locked: false, ...change } : p));
      expect(send.execute(SENDER, input({ kind: "everyone" }))).toEqual({ ok: false, error: "actor_not_admin" });
    }
    expect(send.execute(77, input({ kind: "everyone" }))).toEqual({ ok: false, error: "actor_not_admin" });
    nothingSent();
  });

  it("AC-10 báo đúng từng người nhận, sau khi transaction xong", () => {
    send.execute(SENDER, input({ kind: "tool", tool: "worklog-assistant" }));
    expect(signals).toEqual([
      { topics: ["app.messages"], userId: 2, inTransaction: false },
      { topics: ["app.messages"], userId: 5, inTransaction: false },
    ]);
  });
});

describe("ListAudiences (223)", () => {
  it("bỏ người gọi và tài khoản khoá; mỗi tool đúng những người mà gửi theo tool đó sẽ tới", () => {
    expect(new ListAudiences({ directory: { list: () => people }, tools: TOOLS }).execute(SENDER)).toEqual({
      people: [{ userId: 2, username: "an" }, { userId: 3, username: "binh" }, { userId: 5, username: "admin-hai" }, { userId: 6, username: "chua-co-tool" }],
      tools: [{ tool: "translator", userIds: [5] }, { tool: "worklog-assistant", userIds: [2, 5] }, { tool: "todo", userIds: [3, 5] }],
    });
  });
});

describe("SentMessages (223 AC-8)", () => {
  it("số đã đọc và tên từng người; người bị khoá sau khi nhận vẫn được đếm và có cờ", () => {
    send.execute(SENDER, input({ kind: "people", userIds: [2, 3, 6] }));
    messages.markRead(3, 1);
    people = people.map((p) => (p.userId === 6 ? { ...p, locked: true } : p));
    expect(sent.list(null).messages[0]).toMatchObject({ recipients: 3, read: 1 });
    expect(sent.recipients(1)).toEqual([
      { userId: 2, username: "an", locked: false, read: false },
      { userId: 3, username: "binh", locked: false, read: true },
      { userId: 6, username: "chua-co-tool", locked: true, read: false },
    ]);
    expect(sent.recipients(2)).toBeNull();
  });

  it("mới nhất trước, chia trang bằng id tin cuối, không lặp không sót", () => {
    for (let i = 1; i <= SENT_PAGE_SIZE + 2; i++) send.execute(SENDER, input({ kind: "everyone" }, { body: `tin ${i}` }));
    const first = sent.list(null);
    expect(first.hasMore).toBe(true);
    expect(first.messages.map((m) => m.id)).toEqual(Array.from({ length: SENT_PAGE_SIZE }, (_, i) => SENT_PAGE_SIZE + 2 - i));
    const rest = sent.list(first.messages.at(-1)!.id);
    expect(rest.messages.map((m) => m.id)).toEqual([2, 1]);
    expect(rest.hasMore).toBe(false);
  });
});
