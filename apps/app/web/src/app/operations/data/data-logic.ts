/** Luật chọn câu và định dạng của trang Dữ liệu (228, mục UI). Thuần: ngày tính trên chuỗi `YYYY-MM-DD` của server. */
import { scanCopy } from "../../../tools/translator/features/board-scan/index.ts";
import { scanTimeOnDay } from "../../../tools/translator/shared/board-scan.ts";
import type { DataKind, DataOverviewDto, IdleBoardDto, KindSizeDto, PausedBoardDto } from "./api.ts";
import { dataCopy as copy } from "./data-copy.ts";

const KB = 1024;
const MB = KB ** 2;
const GB = KB ** 3;
/** Ổ đĩa dưới mốc này là mốc trang Cần xử lý bắt đầu nhắc (227). */
const LOW_DISK_BYTES = 5 * GB;

const numbers = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const rounded = (n: number): string => (n < 10 ? numbers : whole).format(n);

/** Từ 10 trở lên là số nguyên, dưới 10 một số lẻ; dưới 1 MB ghi KB. Dấu âm do câu nói lo. */
export function sizeText(bytes: number): string {
  const n = Math.abs(bytes);
  // Xét đơn vị trên số đã làm tròn: sát ranh giới thì lên đơn vị trên, không ghi "1.024 KB".
  if (n < MB && Math.round(n / KB) < 1024) return `${rounded(n / KB)} KB`;
  return n < GB && Math.round(n / MB) < 1024 ? `${rounded(n / MB)} MB` : `${rounded(n / GB)} GB`;
}

/** Ổ dưới mốc thì không làm tròn lên tới mốc: 4,99 GB ghi "5 GB" là trái câu. */
const freeText = (bytes: number): string => (bytes < LOW_DISK_BYTES && bytes >= 4.9 * GB ? "4,9 GB" : sizeText(bytes));

const isLowDisk = ({ disk, tight }: DataOverviewDto): boolean => tight && disk !== null && disk.freeBytes < LOW_DISK_BYTES;

export function summaryText(data: DataOverviewDto): string {
  const total = sizeText(data.totalBytes);
  const { disk, tight, monthsLeft } = data;
  if (disk === null) return copy.summary.plain(total);
  if (isLowDisk(data)) return copy.summary.lowDisk(freeText(disk.freeBytes));
  if (!tight || monthsLeft === null) return copy.summary.calm(total);
  return monthsLeft === 0 ? copy.summary.underMonth(total) : copy.summary.months(total, monthsLeft);
}

const savedBackups = ({ backups }: DataOverviewDto) => (backups === null || backups.files === 0 ? null : { files: backups.files, size: sizeText(backups.bytes), count: backups.files });

/** Chiều của tốc độ; làm tròn ra 0 KB là không đổi. */
function trend(perMonthBytes: number): "up" | "down" | "flat" {
  if (Math.abs(perMonthBytes) < 0.05 * KB) return "flat";
  return perMonthBytes > 0 ? "up" : "down";
}

const plainGrowth = (perMonthBytes: number): string => {
  const way = trend(perMonthBytes);
  return way === "flat" ? copy.growth.flat : copy.growth[way](sizeText(perMonthBytes));
};

export function growthText(data: DataOverviewDto): string {
  const text = copy.growth;
  const backups = savedBackups(data);
  if (isLowDisk(data)) return text.lowDisk(sizeText(data.totalBytes), backups);
  if (data.growth === null) return text.unknown;
  const { perMonthBytes } = data.growth;
  if (trend(perMonthBytes) !== "up") return plainGrowth(perMonthBytes);
  const up = text.up(sizeText(perMonthBytes));
  if (!data.tight) return `${up} ${text.year(sizeText(data.totalBytes + 12 * perMonthBytes))}`;
  // Mỗi bản sao lưu to bằng DB: DB thêm bao nhiêu thì ổ đĩa mất bấy nhiêu lần số bản, cộng chính nó.
  return backups === null ? up : `${up} ${text.disk(backups.count, sizeText(perMonthBytes * (backups.count + 1)))}`;
}

export function noteText(data: DataOverviewDto): string {
  const text = copy.note;
  const { disk, monthsLeft, growth } = data;
  const backups = savedBackups(data);
  const backupLine = backups === null ? text.noBackups : text.backups(backups.count, backups.size);
  const lines = ((): string[] => {
    if (disk === null) return [text.noDisk, backupLine];
    if (isLowDisk(data)) return [growth === null ? copy.growth.unknownTight : plainGrowth(growth.perMonthBytes)];
    const free = freeText(disk.freeBytes);
    if (data.tight) return [text.tight(free, data.boards.idle.length > 0)];
    const space = monthsLeft === null ? text.free(free) : monthsLeft > 24 ? text.freeYears(free) : text.freeMonths(free, monthsLeft);
    return [space, backupLine];
  })();
  return [...lines, text.lag].join(" ");
}

export type ShownKind = Exclude<DataKind, "issue_list" | "metrics">;

export interface KindRow {
  readonly kind: ShownKind;
  readonly name: string;
  readonly description: string;
  readonly size: string;
  readonly percent: string;
  /** Bề rộng thanh, phần trăm so với loại lớn nhất. */
  readonly width: number;
}

/** Tám loại của server thành sáu hàng: `issue_list`, `metrics` vào "Khác"; lớn trước, chỗ trống cuối. */
export function kindRows(kinds: readonly KindSizeDto[], totalBytes: number): readonly KindRow[] {
  const sums = new Map<ShownKind, number>();
  for (const { kind, bytes } of kinds) {
    const shown: ShownKind = kind === "issue_list" || kind === "metrics" ? "other" : kind;
    sums.set(shown, (sums.get(shown) ?? 0) + bytes);
  }
  const largest = Math.max(1, ...sums.values());
  return [...sums]
    .sort(([a, x], [b, y]) => Number(a === "free") - Number(b === "free") || y - x)
    .map(([kind, bytes]) => {
      const [name, description] = copy.kinds.names[kind];
      return { kind, name, description, size: sizeText(bytes), percent: `${totalBytes > 0 ? Math.round((bytes / totalBytes) * 100) : 0}%`, width: Math.round((bytes / largest) * 1000) / 10 };
    });
}

const addDays = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** "17/08". */
const dayMonth = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export type EmptyReason = "not_started" | "counting" | "none";

export function emptyIdle({ countedSince, idleAfterDays }: DataOverviewDto["boards"], today: string): { readonly reason: EmptyReason; readonly text: string } {
  const text = copy.idle;
  if (countedSince === null) return { reason: "not_started", text: text.notStarted };
  if (daysBetween(countedSince, today) < idleAfterDays) return { reason: "counting", text: text.counting(dayMonth(countedSince), dayMonth(addDays(countedSince, idleAfterDays))) };
  return { reason: "none", text: text.none };
}

export const boardName = ({ title, owner, number }: { readonly title: string | null; readonly owner: string; readonly number: number }): string => title || `${owner}/${number}`;

/** Có kana hay chữ Hán: gắn `lang="ja"`. */
export const isJapanese = (text: string): boolean => /[぀-ヿ㐀-鿿ｦ-ﾟ]/.test(text);

export type BoardArea = "idle" | "paused";

export interface BoardResult {
  /** `removed` → `data-removed`, `scan` → `data-scan-result`. */
  readonly kind: "removed" | "scan";
  /** Khối muốn hiện câu. */
  readonly area: BoardArea;
  readonly text: string;
}

/** Câu kết quả hiện ở khối nào: khối tạm dừng hết board thì chuyển lên khối board không ai mở. */
export const resultFor = (result: BoardResult | null, area: BoardArea, pausedCount: number): BoardResult | null =>
  result !== null && (pausedCount === 0 ? "idle" : result.area) === area ? result : null;

/** Câu dẫn nói app không lấy nội dung mới: sai khi mọi board trong khối đều đang chờ quét lại. */
export const showPausedLead = (boards: readonly PausedBoardDto[]): boolean => boards.some((b) => b.scan.state === "paused");

export function pausedRowView(board: PausedBoardDto, now: Date = new Date()) {
  const { state, pausedAt, pausedBy } = board.scan;
  return {
    name: boardName(board),
    ref: `${board.owner}/${board.number}`,
    state: state === "catching_up" ? ("catching_up" as const) : ("paused" as const),
    since: state === "paused" ? scanCopy.since(scanTimeOnDay(pausedAt ?? "", now), pausedBy) : null,
    issues: copy.idle.issues(board.issues),
    text: copy.idle.text(sizeText(board.bytes)),
    members: board.members.length === 0 ? copy.idle.adminOnly : board.members.join(", "),
  };
}

export function idleRowView(board: IdleBoardDto, today: string) {
  const text = copy.idle;
  const never = board.lastOpenedOn === null;
  return {
    name: boardName(board),
    ref: `${board.owner}/${board.number}`,
    opened: board.lastOpenedOn === null ? text.neverSince(dayMonth(addDays(today, -board.idleDays))) : dayMonth(board.lastOpenedOn),
    openedSub: never ? text.days(board.idleDays) : text.daysAgo(board.idleDays),
    issues: text.issues(board.issues),
    text: text.text(sizeText(board.bytes)),
    translations: text.translations(board.translations),
    members: board.members.length === 0 ? text.adminOnly : board.members.join(", "),
  };
}
