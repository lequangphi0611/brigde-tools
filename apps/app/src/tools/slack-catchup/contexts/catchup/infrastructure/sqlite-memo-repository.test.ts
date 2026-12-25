import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import { openDatabase, type Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import type { MemoAiCallStat } from "../application/memo-ai-calls.ts";
import type { MemoChannelNotes, MemoContent, NewMemo } from "../application/memo-repository.port.ts";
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

describe("177 SqliteMemoRepository đọc, liệt kê, xoá", () => {
  const content: MemoContent = { status: "done", reason: null, items: [{ group: "fyi", text: "mục", pointCodes: ["ch1-p1"] }], duplicates: 0, invalidCodes: 0, droppedItems: 0, model: "m", droppedPoints: [], waitingMoved: [], mentions: [] };
  const finished = (over: Partial<NewMemo> = {}, stored: MemoContent = content) => {
    const id = repository.create(memo(over));
    repository.finish(id, { status: "done", reason: null, finishedAt: "t1", content: stored, channels: [notes("ok"), notes("slack_error")] });
    repository.addAiCalls(id, [call()]);
    return id;
  };

  it("AC-2 danh sách mới nhất trước, chỉ memo của người đó", () => {
    const [first, , last] = [finished(), finished({ userId: 8 }), finished()];
    expect(repository.listOf(PHI)).toEqual([repository.of(PHI, last!), repository.of(PHI, first!)]);
    expect(repository.listOf(9)).toEqual([]);
  });

  it("AC-3, AC-4 nội dung đọc lại nguyên vẹn; người khác → null; chưa có kết quả → mọi phần null", () => {
    const id = finished();
    expect(repository.resultOf(PHI, id)).toEqual({ content, channels: [notes("ok"), notes("slack_error")] });
    expect([repository.resultOf(8, id), repository.resultOf(PHI, 99)]).toEqual([null, null]);
    expect(repository.resultOf(PHI, repository.create(memo()))).toEqual({ content: null, channels: [null, null] });
  });

  it("AC-5 xoá cả ba bảng của đúng memo đó; người khác không xoá được; id không cấp lại", () => {
    const [kept, id] = [finished(), finished()];
    expect([repository.remove(8, id), repository.remove(PHI, 99), count("catchup_memo")]).toEqual([false, false, 2]);
    expect([repository.remove(PHI, id), repository.remove(PHI, id)]).toEqual([true, false]);
    expect([count("catchup_memo"), count("catchup_memo_channel"), count("catchup_memo_ai_call")]).toEqual([1, 2, 1]);
    expect(repository.resultOf(PHI, kept)?.content).toEqual(content);
    expect(finished()).toBe(id + 1);
  });

  /** Nhiều memo, nhiều cỡ chữ: SQLite dời hàng giữa các trang ngay lúc ghi, nên một memo một cỡ không đủ để thấy chữ sót. */
  it("AC-6 xoá memo thì chữ của nó không còn chỗ nào trong file app.db, memo giữ lại còn nguyên", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) % n;
    const leftovers: string[] = [];
    for (let round = 0; round < 25; round++) {
      const dir = mkdtempSync(join(tmpdir(), "catchup-memo-"));
      const file = join(dir, "app.db");
      const onDisk = openDatabase(file);
      try {
        runMigrations(onDisk, loadMigrations());
        repository = new SqliteMemoRepository(onDisk);
        const text = (mark: string) => mark.repeat(1 + random([20, 200, 2_000][random(3)]!));
        const saved = Array.from({ length: 2 + random(6) }, (_, i) => {
          const mark = `MEMO-${round}-${i}~`;
          const id = onDisk.transaction(() => repository.create(memo({ callNames: [mark] })));
          onDisk.transaction(() => {
            const channels = [notes("ok"), notes("ok")].map((n) => ({ ...n, messages: [{ code: text(mark), ts: "1.0", threadTs: null }] }));
            repository.finish(id, { status: "done", reason: null, finishedAt: "t1", content: { ...content, items: [{ group: "fyi", text: text(mark), pointCodes: [] }] }, channels });
            repository.addAiCalls(id, [call()]);
          });
          return { id, mark };
        });
        const [kept, ...removed] = saved;
        const bytes = () => (onDisk.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)"), readFileSync(file));
        const before = bytes();
        expect(saved.every(({ mark }) => before.includes(mark))).toBe(true);
        for (const { id } of removed) expect(onDisk.transaction(() => repository.remove(PHI, id))).toBe(true);
        const after = bytes();
        leftovers.push(...removed.flatMap(({ mark }) => (after.includes(mark) ? [mark] : [])));
        expect([after.includes(kept!.mark), repository.resultOf(PHI, kept!.id)?.content?.status]).toEqual([true, "done"]);
      } finally {
        onDisk.close();
        rmSync(dir, { recursive: true, force: true });
      }
    }
    expect(leftovers).toEqual([]);
  });
});
