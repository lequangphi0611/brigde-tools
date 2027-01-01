import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { StorageSizes } from "../../../shared/ports/storage-sizes.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import { addVnDays, vnDateOf, type VnDate } from "../../../shared/vn-date.ts";
import { GROWTH_DAYS, growthOf, isTight, monthsLeft, type DataGrowth } from "../domain/data-growth.ts";
import { sizeByKind, type DataKind, type KindSize } from "../domain/data-kind.ts";
import type { IdleBoard, IdleBoardCost, IdleBoardList, IdleBoards } from "./idle-boards.port.ts";
import type { SpeedRepository } from "./speed-repository.port.ts";

export interface BackupFilesSize {
  readonly files: number;
  readonly bytes: number;
}

export interface DataOverview {
  readonly today: VnDate;
  /** Cỡ file DB, không gồm file ghi tạm. */
  readonly totalBytes: number;
  /** `null`: bản Node đang chạy không đo được từng loại. */
  readonly kinds: readonly KindSize[] | null;
  /** `null`: chưa đủ số đo. */
  readonly growth: DataGrowth | null;
  /** `null`: chưa đọc được ổ đĩa. */
  readonly disk: { readonly freeBytes: number; readonly totalBytes: number | null } | null;
  /** `null`: không đọc được thư mục sao lưu. */
  readonly backups: BackupFilesSize | null;
  /** Ổ đĩa còn đủ bao nhiêu tháng với tốc độ này; `null` khi không tính được hoặc DB không tăng. */
  readonly monthsLeft: number | null;
  readonly tight: boolean;
  readonly boards: IdleBoardList<IdleBoard & IdleBoardCost>;
}

export interface GetDataOverviewDeps {
  readonly storage: StorageSizes;
  /** Bảng thuộc loại dữ liệu nào (nền tảng khai, context nhận như dữ liệu). */
  readonly kindOf: (table: string) => Exclude<DataKind, "free">;
  readonly speed: Pick<SpeedRepository, "machineSince">;
  readonly backups: () => BackupFilesSize | null;
  readonly boards: Pick<IdleBoards, "withCosts">;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
}

/** App đang lưu gì, phình nhanh cỡ nào, và board nào không ai mở (228, spec mục Luật). Chỉ gọi khi không ở trong transaction nào. */
export class GetDataOverview {
  constructor(private readonly deps: GetDataOverviewDeps) {}

  execute(): DataOverview {
    const { storage, kindOf, speed, boards, unitOfWork, clock } = this.deps;
    const today = vnDateOf(clock.now());
    const machine = unitOfWork.run(() => speed.machineSince(addVnDays(today, 1 - GROWTH_DAYS)));
    const { totalBytes, freeBytes, tables } = storage.read();
    const sizes = machine.flatMap(({ day, dbBytes }) => (dbBytes === null ? [] : [{ day, bytes: dbBytes }]));
    const growth = growthOf(sizes.reverse());
    const diskDay = machine.find((d) => d.diskFreeBytes !== null);
    const disk = diskDay ? { freeBytes: diskDay.diskFreeBytes!, totalBytes: diskDay.diskTotalBytes } : null;
    const backups = this.deps.backups();
    const months = monthsLeft(disk?.freeBytes ?? null, growth?.perMonthBytes ?? null, backups?.files ?? 0);
    return {
      today, totalBytes,
      kinds: tables === null ? null : sizeByKind({ totalBytes, freeBytes, tables }, kindOf),
      growth, disk, backups, monthsLeft: months, tight: isTight(months),
      boards: boards.withCosts(),
    };
  }
}
