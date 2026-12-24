import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { MemoAiCallStat } from "../application/memo-ai-calls.ts";
import type { MemoChannelNotes, NewMemo } from "../application/memo-repository.port.ts";
import { SqliteMemoRepository } from "./sqlite-memo-repository.ts";

const PHI = 7;
const channel = (n: number) => ({ label: `ch${n}`, workspaceId: n, workspaceName: `W${n}`, workspaceHost: `w${n}.slack.com`, channelId: `C${n}`, name: `kenh-${n}`, isPrivate: n === 2 });
const memo = (over: Partial<NewMemo> = {}): NewMemo => ({ userId: PHI, from: "2026-11-24", to: "2026-11-25", callNames: ["anh Phi"], channels: [channel(1), channel(2)], createdAt: "t0", ...over });
const notes = (read: MemoChannelNotes["read"]): MemoChannelNotes => ({ read, counts: null, summary: null, messages: [] });
const call = (over: Partial<MemoAiCallStat> = {}): MemoAiCallStat => ({ step: "summarize", channel: "ch1", attempt: 1, contentChars: 5, result: "ok", inputTokens: 100, outputTokens: 7, ms: 3, ...over });

let db: Database;
let repository: SqliteMemoRepository;
beforeEach(() => {
  db = openDatabase(":memory:");
  runMigrations(db, loadMigrations());
  repository = new SqliteMemoRepository(db);
});
afterEach(() => db.close());
const count = (table: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe("176 SqliteMemoRepository", () => {
  it("tạo rồi đọc lại; chỉ chủ đọc được; memo mới nhất theo người", () => {
    const id = repository.create(memo());
    expect(repository.of(PHI, id)).toEqual({ ...memo(), id, status: "running", reason: null, finishedAt: null, reads: [null, null], ai: { calls: 0, inputTokens: null, outputTokens: null } });
    expect([repository.of(8, id), repository.latestOf(8)]).toEqual([null, null]);
    repository.close(id, "cancelled", "t1");
    const next = repository.create(memo({ callNames: [], channels: [channel(1)] }));
    expect(repository.latestOf(PHI)).toMatchObject({ id: next, status: "running", callNames: [], channels: [channel(1)] });
  });

  it("cả app chỉ một memo running, kể cả hai người", () => {
    repository.create(memo());
    expect(() => repository.create(memo({ userId: 8 }))).toThrow();
  });

  it("ghi kết quả một lần; đã kết thúc thì finish và close không đổi gì", () => {
    const id = repository.create(memo());
    const result = { status: "partial" as const, reason: "timeout", finishedAt: "t1", content: null, channels: [notes("ok"), notes("slack_error")] };
    expect(repository.finish(id, result)).toBe(true);
    expect(repository.of(PHI, id)).toMatchObject({ status: "partial", reason: "timeout", finishedAt: "t1", reads: ["ok", "slack_error"] });
    expect([repository.finish(id, { ...result, status: "done" }), repository.close(id, "cancelled", "t2"), repository.interruptRunning("t2")]).toEqual([false, false, 0]);
    expect(repository.of(PHI, id)).toMatchObject({ status: "partial", finishedAt: "t1" });
  });

  it("memo bị huỷ không nhận nội dung; memo dở thành gián đoạn", () => {
    const id = repository.create(memo());
    repository.close(id, "cancelled", "t1");
    expect(repository.finish(id, { status: "done", reason: null, finishedAt: "t2", content: null, channels: [notes("ok"), notes("ok")] })).toBe(false);
    expect(repository.of(PHI, id)).toMatchObject({ status: "cancelled", reads: [null, null] });
    const dangling = repository.create(memo());
    expect(repository.interruptRunning("t3")).toBe(1);
    expect(repository.of(PHI, dangling)).toMatchObject({ status: "interrupted", finishedAt: "t3" });
  });

  it("số đo gọi AI: cộng token theo memo, gateway không báo thì null; memo không còn thì không ghi", () => {
    const id = repository.create(memo());
    repository.addAiCalls(id, [call(), call({ step: "merge", channel: null, inputTokens: 50, outputTokens: null }), call({ result: "timeout", inputTokens: null, outputTokens: null })]);
    expect(repository.of(PHI, id)?.ai).toEqual({ calls: 3, inputTokens: 150, outputTokens: 7 });
    repository.addAiCalls(99, [call()]);
    expect(count("catchup_memo_ai_call")).toBe(3);
  });
});
