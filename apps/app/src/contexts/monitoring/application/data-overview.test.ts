import { beforeEach, describe, expect, it } from "vitest";
import type { StorageSizesReading } from "../../../shared/ports/storage-sizes.port.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { addVnDays, type VnDate } from "../../../shared/vn-date.ts";
import type { DataKind } from "../domain/data-kind.ts";
import type { MachineDay } from "../domain/machine.ts";
import { GetDataOverview, type BackupFilesSize } from "./data-overview.ts";

const TODAY = "2026-12-30" as VnDate;
const MB = 1024 ** 2;
const GB = 1024 ** 3;
const ago = (n: number): VnDate => addVnDays(TODAY, -n);
const KINDS: Record<string, Exclude<DataKind, "free">> = { content: "issue_content", translation: "translation_cache", todo: "personal", note: "personal" };
const BOARDS = { countedSince: null, idleAfterDays: 30, idle: [], paused: [] };
const machineDay = (day: VnDate, over: Partial<MachineDay> = {}): MachineDay => ({ day, cpuPeakPercent: null, cpuPeakAt: null, ramPeakBytes: 0, ramTotalBytes: 0, appRamPeakBytes: 0, diskFreeBytes: 35 * GB, diskTotalBytes: 256 * GB, dbBytes: null, readAt: `${day}T00:00:00.000Z`, ...over });

let reading: StorageSizesReading;
let machine: MachineDay[];
let backups: BackupFilesSize | null;
let asked: VnDate[];
let overview: GetDataOverview;

beforeEach(() => {
  reading = { totalBytes: 100, freeBytes: 10, tables: [{ table: "content", bytes: 30 }, { table: "translation", bytes: 40 }, { table: "todo", bytes: 5 }, { table: "note", bytes: 7 }] };
  machine = [];
  backups = { files: 11, bytes: 330 };
  asked = [];
  const clock = new ControllableClock();
  clock.set("2026-12-30T03:00:00.000Z");
  overview = new GetDataOverview({
    storage: { read: () => reading }, kindOf: (t) => KINDS[t] ?? "other",
    speed: { machineSince: (from) => (asked.push(from), machine.filter((d) => d.day >= from)) },
    backups: () => backups, boards: { withCosts: () => BOARDS }, unitOfWork: { run: (fn) => fn() }, clock,
  });
});

describe("GetDataOverview (228)", () => {
  it("AC-1 đủ 8 loại, lớn trước, chỗ trống ở cuối, cộng lại bằng tổng; phần không thuộc bảng nào vào Khác", () => {
    const view = overview.execute();
    expect(view.kinds).toEqual([
      { kind: "translation_cache", bytes: 40 }, { kind: "issue_content", bytes: 30 }, { kind: "personal", bytes: 12 }, { kind: "other", bytes: 8 },
      { kind: "issue_translation", bytes: 0 }, { kind: "issue_list", bytes: 0 }, { kind: "metrics", bytes: 0 }, { kind: "free", bytes: 10 },
    ]);
    expect(view.kinds!.reduce((n, k) => n + k.bytes, 0)).toBe(view.totalBytes);
  });

  it("AC-1 không đo được từng loại thì vẫn có tổng", () => {
    reading = { ...reading, tables: null };
    expect(overview.execute()).toMatchObject({ totalBytes: 100, kinds: null });
  });

  it("chưa có số đo nào của máy", () => {
    expect(overview.execute()).toEqual({ today: TODAY, totalBytes: 100, kinds: expect.any(Array), growth: null, disk: null, backups, monthsLeft: null, tight: false, boards: BOARDS });
  });

  it("AC-2, AC-3 tốc độ từ cỡ DB 30 ngày gần nhất, bỏ ngày không đọc được DB; ổ đĩa lấy lần đọc mới nhất có số", () => {
    machine = Array.from({ length: 40 }, (_, n) => machineDay(ago(n), { dbBytes: n === 5 ? null : (4_000 - n * 10) * MB, diskFreeBytes: n === 0 ? null : n === 1 ? 35 * GB : 99 * GB }));
    const view = overview.execute();
    expect(asked).toEqual([ago(29)]);
    expect(view.growth).toEqual({ from: ago(28), to: ago(1), bytes: 270 * MB, perMonthBytes: 300 * MB });
    expect(view).toMatchObject({ disk: { freeBytes: 35 * GB, totalBytes: 256 * GB }, monthsLeft: 8, tight: true });
    backups = null;
    expect(overview.execute()).toMatchObject({ backups: null, monthsLeft: 102, tight: false });
  });

  it("AC-3 ổ đĩa gần đầy thì cần lo dù chưa biết tốc độ", () => {
    machine = [machineDay(TODAY, { diskFreeBytes: 4 * GB, diskTotalBytes: null })];
    expect(overview.execute()).toMatchObject({ growth: null, disk: { freeBytes: 4 * GB, totalBytes: null }, monthsLeft: 0, tight: true });
  });
});
