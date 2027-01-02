import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { MemorySettingStore } from "../../../shared/testing/memory-setting-store.ts";
import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";
import { SqliteUsageRepository } from "../infrastructure/sqlite-usage-repository.ts";
import type { Account } from "./account-directory.port.ts";
import { GetUsageOverview, USES_DAYS, type PersonToolUse, type PersonUsage, type UsageOverview } from "./usage-overview.ts";
import { USAGE_THRESHOLDS_SETTING_KEY, UsageThresholdSetting } from "./usage-thresholds.ts";

const TODAY = "2026-12-30" as VnDate;
const TOOLS = [{ id: "translator", adminOnly: false }, { id: "worklog", adminOnly: false }, { id: "todo", adminOnly: false }, { id: "slack", adminOnly: true }];
let usage: SqliteUsageRepository;
let settings: MemorySettingStore;
let clock: ControllableClock;
let accounts: Account[];
let overview: () => UsageOverview;

/** Cấp lúc 00:30 giờ VN của ngày đó, còn là ngày hôm trước theo UTC: đọc nhầm ngày UTC thì lệch một ngày. */
const grant = (tool: string, daysAgo: number) => ({ tool, grantedAt: `${addVnDays(TODAY, -daysAgo - 1)}T17:30:00.000Z` });
const member = (userId: number, username: string, tools: Account["tools"], extra: Partial<Account> = {}): Account => ({ userId, username, isAdmin: false, locked: false, tools, ...extra });
const used = (userId: number, tool: string, ...daysAgo: number[]) => {
  for (const n of daysAgo) usage.addUse(addVnDays(TODAY, -n), { userId, tool, kind: "open" });
};
const person = (username: string): PersonUsage => overview().people.find((p) => p.username === username)!;
const cell = (username: string, tool: string): PersonToolUse | undefined => person(username).tools.find((t) => t.tool === tool);

beforeEach(() => {
  const db = openAppStorage({ path: ":memory:" });
  usage = new SqliteUsageRepository(db);
  settings = new MemorySettingStore();
  clock = new ControllableClock();
  clock.set("2026-12-29T17:30:00Z"); // 00:30 ngày 30 giờ VN
  accounts = [];
  const get = new GetUsageOverview({ usage, accounts: { list: () => accounts }, thresholds: new UsageThresholdSetting(settings), tools: TOOLS, unitOfWork: new SqliteUnitOfWork(db), clock });
  overview = () => get.execute();
});

describe("GetUsageOverview (224)", () => {
  it("AC-1, AC-2 xếp nhóm theo ngày VN, người theo tên", () => {
    used(99, "todo", 60);
    accounts = [member(1, "Dung", [grant("todo", 50)]), member(2, "an", [grant("todo", 50)]), member(3, "chi", [grant("todo", 8)]), member(4, "Binh", [grant("todo", 7)])];
    used(1, "todo", 40, 29);
    used(2, "todo", 30);
    const view = overview();
    expect([view.today, view.countedSince, view.thresholds, view.regularDays]).toEqual([TODAY, addVnDays(TODAY, -60), { startDays: 7, idleDays: 30 }, 10]);
    expect(view.people.map((p) => [p.username, p.group, p.tools[0]?.state, p.lastUsedDaysAgo, p.tools[0]?.lastUsedDaysAgo, p.tools[0]?.grantedDaysAgo])).toEqual([
      ["an", "idle", "idle", 30, 30, 50],
      ["Binh", "undecided", "new", null, null, 7],
      ["chi", "not_started", "not_started", null, null, 8],
      ["Dung", "active", "active", 29, 29, 50],
    ]);
  });

  it("AC-3 chưa đếm đủ lâu thì chưa kết luận; đủ rồi thì lâu không dùng, không có số ngày; chưa có số nào thì không ai lâu không dùng", () => {
    accounts = [member(1, "an", [grant("todo", 100)])];
    expect([overview().countedSince, person("an").group, cell("an", "todo")?.state]).toEqual([null, "undecided", "unknown"]);
    used(99, "todo", 10);
    expect([person("an").group, cell("an", "todo")?.state]).toEqual(["undecided", "unknown"]);
    used(99, "translator", 30);
    expect(person("an")).toMatchObject({ group: "idle", lastUsedDaysAgo: null, tools: [{ state: "idle", lastUsedDaysAgo: null, grantedDaysAgo: 100 }] });
  });

  it("AC-4 bỏ một tool nhưng vẫn dùng tool khác: vẫn đang dùng, từng ô nói riêng", () => {
    used(99, "todo", 200);
    accounts = [member(1, "an", [grant("todo", 20), grant("translator", 150), grant("worklog", 150)])];
    used(1, "worklog", 0);
    used(1, "translator", 67, 80);
    expect(person("an").group).toBe("active");
    expect(person("an").tools.map((t) => [t.tool, t.state, t.lastUsedDaysAgo])).toEqual([["translator", "idle", 67], ["worklog", "active", 0], ["todo", "not_started", null]]);
  });

  it("AC-5 cấp lại thì chờ thêm; tool đã thu hồi không có ô nhưng lần dùng vẫn tính cho người", () => {
    used(99, "todo", 200);
    accounts = [member(1, "an", [grant("todo", 3)]), member(2, "binh", [grant("worklog", 20)])];
    used(1, "todo", 100);
    used(2, "todo", 1);
    expect([person("an").group, cell("an", "todo")?.state]).toEqual(["undecided", "new"]);
    expect(person("binh")).toMatchObject({ group: "active", lastUsedDaysAgo: 1, tools: [{ tool: "worklog", state: "not_started" }] });
    expect(cell("binh", "todo")).toBeUndefined();
    expect(overview().tools.find((t) => t.tool === "todo")).toMatchObject({ granted: 1, active: 0 });
  });

  it("AC-6 admin có mọi tool và không bao giờ là chưa bắt đầu; người bị khoá không có mặt ở đâu", () => {
    used(99, "todo", 200);
    accounts = [member(1, "sep", [], { isAdmin: true }), member(2, "khoa", [grant("todo", 50)], { locked: true }), member(3, "trong", []), member(4, "cu", [grant("slack", 50), grant("bo", 50)])];
    used(2, "todo", 0);
    const view = overview();
    expect(view.people.map((p) => [p.username, p.group, p.tools.map((t) => t.state)])).toEqual([["cu", "undecided", []], ["sep", "undecided", ["unused", "unused", "unused", "unused"]], ["trong", "undecided", []]]);
    expect(view.tools).toEqual(TOOLS.map((t) => ({ tool: t.id, adminOnly: t.adminOnly, granted: 1, active: 0, regular: 0 })));
    used(1, "slack", 2);
    expect(person("sep").group).toBe("active");
  });

  it("AC-7 đếm được cấp, đang dùng, dùng đều từ 10 ngày; đã bỏ thì không còn là dùng đều", () => {
    accounts = [member(1, "an", [grant("todo", 90)]), member(2, "binh", [grant("todo", 90)]), member(3, "chi", [grant("todo", 90)]), member(4, "sep", [], { isAdmin: true })];
    used(1, "todo", ...Array.from({ length: 10 }, (_, i) => i + 8), 40);
    used(2, "todo", ...Array.from({ length: 9 }, (_, i) => i), 30, 31);
    const todo = () => overview().tools.find((t) => t.tool === "todo");
    expect(todo()).toEqual({ tool: "todo", adminOnly: false, granted: 4, active: 2, regular: 1 });
    settings.set(USAGE_THRESHOLDS_SETTING_KEY, JSON.stringify({ startDays: 7, idleDays: 7 }));
    expect(todo()).toMatchObject({ active: 1, regular: 0 });
  });

  it("AC-8 dãy 30 ngày, hôm nay ở cuối, cộng lượt mở và thao tác, bỏ ngày cũ hơn", () => {
    accounts = [member(1, "an", [grant("todo", 90), grant("worklog", 90)])];
    used(1, "todo", 0, 0, 29, 30);
    usage.addUse(TODAY, { userId: 1, tool: "todo", kind: "action" });
    const uses = cell("an", "todo")!.uses;
    expect([uses.length, uses[0], uses[USES_DAYS - 1], uses.filter((n) => n > 0).length]).toEqual([30, 1, 3, 2]);
    expect(cell("an", "worklog")!.uses).toEqual(new Array(30).fill(0));
  });

  it("đồng hồ máy bị chỉnh lùi: ngày ở tương lai tính là hôm nay, không hỏng", () => {
    accounts = [member(1, "an", [grant("todo", -2)])];
    used(1, "todo", -3);
    expect([overview().countedSince, cell("an", "todo")?.lastUsedDaysAgo, cell("an", "todo")?.grantedDaysAgo]).toEqual([addVnDays(TODAY, 3), 0, 0]);
    expect(cell("an", "todo")!.uses).toHaveLength(30);
    expect(cell("an", "todo")!.uses[29]).toBe(1);
  });
});

describe("UsageThresholdSetting (224)", () => {
  it("AC-9 giữ qua lần chạy sau; chưa đặt hoặc giá trị hỏng → mặc định", () => {
    expect(new UsageThresholdSetting(settings).read()).toEqual({ startDays: 7, idleDays: 30 });
    new UsageThresholdSetting(settings).write({ startDays: 14, idleDays: 60 });
    expect(new UsageThresholdSetting(settings).read()).toEqual({ startDays: 14, idleDays: 60 });
    for (const bad of ["{", "null", '{"startDays":0,"idleDays":60}']) {
      settings.set(USAGE_THRESHOLDS_SETTING_KEY, bad);
      expect(new UsageThresholdSetting(settings).read()).toEqual({ startDays: 7, idleDays: 30 });
    }
  });
});
