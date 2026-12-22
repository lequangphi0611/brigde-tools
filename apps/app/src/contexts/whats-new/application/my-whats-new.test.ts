import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import type { Database } from "../../../shared/infrastructure/sqlite/open-database.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { clearAllTables } from "../../../shared/testing/clear-storage.ts";
import type { WhatsNewReader } from "../domain/visibility.ts";
import type { WhatsNewBatch, WhatsNewEntry } from "../domain/whats-new.ts";
import { SqliteWhatsNewSeenRepository } from "../infrastructure/sqlite-whats-new-seen-repository.ts";
import type { AccountCreatedAtReader } from "./account-created-at.port.ts";
import { GetMyUnseenWhatsNew, MarkWhatsNewSeen } from "./my-whats-new.ts";
import type { WhatsNewSourceResult } from "./whats-new-batch-source.port.ts";
import { WhatsNewCatalog } from "./whats-new-catalog.ts";

const e = (tool: string, audience: "everyone" | "admin" = "everyone"): WhatsNewEntry => ({ tool, audience, kind: "feature", text: `Thay đổi của ${tool} cho ${audience}.` });
const batch = (id: string, entries: readonly WhatsNewEntry[] = [e("app")], publish = true): WhatsNewBatch => ({
  id,
  date: id.slice(0, 10),
  publish,
  stories: ["130"],
  entries,
});

const ALL = ["app", "translator", "worklog-assistant"];
const ADMIN: WhatsNewReader = { userId: 1, isAdmin: true, tools: ALL };
const MEM: WhatsNewReader = { userId: 2, isAdmin: false, tools: ["app"] };
const MEM_T: WhatsNewReader = { userId: 3, isAdmin: false, tools: ["app", "translator"] };
const OTHER: WhatsNewReader = { userId: 4, isAdmin: false, tools: ["app"] };
const NEWBIE: WhatsNewReader = { userId: 5, isAdmin: false, tools: ["app"] };
const GHOST: WhatsNewReader = { userId: 99, isAdmin: true, tools: ALL };

/** created_at theo tài khoản; 99 không có tài khoản. */
const CREATED: Record<number, string> = {
  1: "2026-12-01T03:00:00.000Z",
  2: "2026-12-01T03:00:00.000Z",
  3: "2026-12-01T03:00:00.000Z",
  4: "2026-12-01T03:00:00.000Z",
  5: "2026-12-29T18:00:00.000Z", // giờ VN 30/12 01:00
};
const accounts: AccountCreatedAtReader = { createdAtOf: (userId) => CREATED[userId] ?? null };

let db: Database;
let source: WhatsNewSourceResult;
let catalog: WhatsNewCatalog;
let seen: SqliteWhatsNewSeenRepository;
let getUnseen: GetMyUnseenWhatsNew;
let markSeen: MarkWhatsNewSeen;

const setBatches = (...batches: WhatsNewBatch[]) => {
  source = { batches, problems: [] };
  catalog.load();
};
const ids = (reader: WhatsNewReader) => getUnseen.execute(reader).map((b) => b.id);

beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  source = { batches: [], problems: [] };
  catalog = new WhatsNewCatalog({ read: () => source });
  seen = new SqliteWhatsNewSeenRepository(db);
  getUnseen = new GetMyUnseenWhatsNew(catalog, accounts, seen);
  markSeen = new MarkWhatsNewSeen(catalog, accounts, seen, new SqliteUnitOfWork(db));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("GetMyUnseenWhatsNew (125, D-4)", () => {
  it("đợt phát hành, đã lọc mục, mới nhất trên; chỉ id/date/entries", () => {
    setBatches(batch("2026-12-10-a", [e("app"), e("worklog-assistant")]), batch("2026-12-20-a", [e("translator")]), batch("2026-12-15-skip", [e("app")], false));
    expect(getUnseen.execute(MEM_T)).toEqual([
      { id: "2026-12-20-a", date: "2026-12-20", entries: [e("translator")] },
      { id: "2026-12-10-a", date: "2026-12-10", entries: [e("app")] },
    ]);
  });

  it("mốc tài khoản (AC-5): đợt trước ngày tạo (giờ VN) không hiện, cùng ngày vẫn hiện; tài khoản cũ thấy cả ba", () => {
    setBatches(batch("2026-12-29-old"), batch("2026-12-30-same"), batch("2026-12-31-new"));
    expect(ids(NEWBIE)).toEqual(["2026-12-31-new", "2026-12-30-same"]);
    expect(ids(ADMIN)).toEqual(["2026-12-31-new", "2026-12-30-same", "2026-12-29-old"]);
  });

  it("không có tài khoản (createdAtOf null) → không có đợt nào (AC-13)", () => {
    setBatches(batch("2026-12-20-a"));
    expect(getUnseen.execute(GHOST)).toEqual([]);
  });
});

describe("MarkWhatsNewSeen (125, D-6, D-7, AC-6, AC-7)", () => {
  it("đánh dấu theo tài khoản, áp cho mọi lần lấy của tài khoản đó; người khác không đổi; lặp lại và id trùng idempotent", () => {
    setBatches(batch("2026-12-20-a"), batch("2026-12-21-b"));
    markSeen.execute(MEM, ["2026-12-21-b"]);
    expect(ids(MEM)).toEqual(["2026-12-20-a"]);
    expect(ids(OTHER)).toEqual(["2026-12-21-b", "2026-12-20-a"]);
    markSeen.execute(MEM, ["2026-12-21-b", "2026-12-21-b"]);
    expect(ids(MEM)).toEqual(["2026-12-20-a"]);
    expect([...seen.seenBatchIds(MEM.userId)]).toEqual(["2026-12-21-b"]);
  });

  it("chỉ ghi đợt đang hiện với người gọi; đợt không thấy được lúc đánh dấu hiện sau khi được cấp thêm tool (AC-7)", () => {
    setBatches(batch("2026-12-20-t", [e("translator")]), batch("2026-12-20-w", [e("worklog-assistant")]));
    markSeen.execute(MEM_T, ["2026-12-20-t", "2026-12-20-w", "2026-12-25-khong-co"]);
    expect(ids(MEM_T)).toEqual([]);
    expect([...seen.seenBatchIds(MEM_T.userId)]).toEqual(["2026-12-20-t"]);
    const granted: WhatsNewReader = { ...MEM_T, tools: [...MEM_T.tools, "worklog-assistant"] };
    expect(ids(granted)).toEqual(["2026-12-20-w"]);
  });

  it("đợt bỏ qua, đợt trước mốc, id không tồn tại: bỏ qua, không lỗi, không ghi (AC-4, AC-5)", () => {
    setBatches(batch("2026-12-15-skip", [e("app")], false), batch("2026-12-29-old"), batch("2026-12-30-same"));
    markSeen.execute(ADMIN, ["2026-12-15-skip", "2026-12-25-khong-co"]);
    markSeen.execute(NEWBIE, ["2026-12-29-old"]);
    expect([...seen.seenBatchIds(ADMIN.userId)]).toEqual([]);
    expect([...seen.seenBatchIds(NEWBIE.userId)]).toEqual([]);
    expect(ids(NEWBIE)).toEqual(["2026-12-30-same"]);
  });

  it("đợt đã đánh dấu đánh dấu lại vẫn được (không lỗi, không đổi)", () => {
    setBatches(batch("2026-12-20-a"));
    markSeen.execute(MEM, ["2026-12-20-a"]);
    expect(() => markSeen.execute(MEM, ["2026-12-20-a"])).not.toThrow();
    expect([...seen.seenBatchIds(MEM.userId)]).toEqual(["2026-12-20-a"]);
  });

  it("không có tài khoản → đánh dấu không ghi gì (AC-13)", () => {
    setBatches(batch("2026-12-20-a"));
    markSeen.execute(GHOST, ["2026-12-20-a"]);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM whats_new_seen").get()).toEqual({ n: 0 });
  });

  it("ghi trong UnitOfWork", () => {
    setBatches(batch("2026-12-20-a"));
    const run = vi.fn((fn: () => unknown) => fn());
    new MarkWhatsNewSeen(catalog, accounts, seen, { run: run as never }).execute(MEM, ["2026-12-20-a"]);
    expect(run).toHaveBeenCalledTimes(1);
    expect([...seen.seenBatchIds(MEM.userId)]).toEqual(["2026-12-20-a"]);
  });
});

describe("đợt biến mất rồi quay lại (125, D-5, AC-11)", () => {
  it("dấu của đợt không còn trong catalog được giữ; đợt quay lại vẫn không hiện với người đã đánh dấu; kho trống thì hiện lại", () => {
    setBatches(batch("2026-12-20-x"), batch("2026-12-21-y"));
    markSeen.execute(MEM, ["2026-12-20-x"]);

    setBatches(batch("2026-12-21-y"));
    expect(ids(MEM)).toEqual(["2026-12-21-y"]);
    markSeen.execute(MEM, ["2026-12-20-x"]);

    setBatches(batch("2026-12-20-x"), batch("2026-12-21-y"));
    expect(ids(MEM)).toEqual(["2026-12-21-y"]);
    expect(ids(OTHER)).toEqual(["2026-12-21-y", "2026-12-20-x"]);

    clearAllTables(db);
    expect(ids(MEM)).toEqual(["2026-12-21-y", "2026-12-20-x"]);
  });
});

describe("không lộ 'ai đã xem' (125, D-9, AC-10)", () => {
  it("lấy và đánh dấu không ghi dòng log nào", () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
    const out = vi.spyOn(process.stdout, "write");
    const err = vi.spyOn(process.stderr, "write");
    setBatches(batch("2026-12-20-a"), batch("2026-12-21-b"));
    getUnseen.execute(MEM);
    markSeen.execute(MEM, ["2026-12-20-a", "2026-12-25-khong-co"]);
    getUnseen.execute(GHOST);
    markSeen.execute(GHOST, ["2026-12-20-a"]);
    for (const s of [...spies, out, err]) expect(s).not.toHaveBeenCalled();
  });
});
