/** Trạng thái quét của một board (018), phần người xem cũng thấy. Khớp `Scan` của API; web không import server. */
export type ScanState = "on" | "paused" | "catching_up";

/** `pausedAt` khác null ⇔ `state` khác `on`: nội dung của board là của lúc này. */
export interface BoardScanDto {
  readonly state: ScanState;
  readonly pausedAt: string | null;
}

export const isScanOff = (scan: BoardScanDto | undefined): scan is BoardScanDto => scan !== undefined && scan.state !== "on";

const p2 = (n: number): string => String(n).padStart(2, "0");

/** `dd/MM` (khác năm: `dd/MM/yyyy`) và `HH:mm` theo giờ trình duyệt. Luôn có ngày: "từ lúc" mà chỉ có giờ thì không biết hôm nào. */
function dayAndTime(iso: string, now: Date): { readonly day: string; readonly time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: iso, time: "" };
  const day = `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
  return { day: d.getFullYear() === now.getFullYear() ? day : `${day}/${d.getFullYear()}`, time: `${p2(d.getHours())}:${p2(d.getMinutes())}` };
}

/** "12/09 14:20". */
export function scanDayTime(iso: string, now: Date = new Date()): string {
  const { day, time } = dayAndTime(iso, now);
  return `${day} ${time}`.trim();
}

/** "14:20 ngày 12/09". */
export function scanTimeOnDay(iso: string, now: Date = new Date()): string {
  const { day, time } = dayAndTime(iso, now);
  return time === "" ? day : `${time} ngày ${day}`;
}

export const SCAN_BADGE = {
  paused: { tone: "neutral", text: "Tạm dừng quét" },
  catching_up: { tone: "warning", text: "Chờ quét lại" },
} as const;

export interface BoardPausedLineView {
  readonly state: "paused" | "catching_up";
  readonly badge: (typeof SCAN_BADGE)[keyof typeof SCAN_BADGE];
  readonly text: string;
  /** Link "Mở trang Project để quét lại": chỉ admin, chỉ khi `paused`. */
  readonly link: boolean;
}

export const BOARD_PAUSED_LINK = "Mở trang Project để quét lại";

/** Dòng ở Inbox, Backlog của board không được quét (018 AC-15); `null` khi đang quét. */
export function boardPausedLine(scan: BoardScanDto | undefined, isAdmin: boolean, now: Date = new Date()): BoardPausedLineView | null {
  if (!isScanOff(scan) || scan.state === "on") return null;
  const since = scanDayTime(scan.pausedAt ?? "", now);
  if (scan.state === "catching_up") {
    return { state: scan.state, badge: SCAN_BADGE.catching_up, text: `Board này sắp được quét lại. Tới lúc đó, nội dung vẫn là của ${since}.`, link: false };
  }
  const base = `Board này tạm dừng quét từ ${since}. Nội dung trong danh sách dừng ở lúc đó. Cần issue nào thì mở ra, bấm “Tải nội dung mới”.`;
  return { state: scan.state, badge: SCAN_BADGE.paused, text: isAdmin ? base : `${base} Cần cả board mới lại thì nhờ admin.`, link: isAdmin };
}

/** Dòng của board ở trang Tình trạng, thay cho kết quả quét cũ; `null` khi đang quét. */
export function scanStatusText(scan: BoardScanDto | undefined, now: Date = new Date()): string | null {
  if (!isScanOff(scan)) return null;
  const since = scanDayTime(scan.pausedAt ?? "", now);
  return scan.state === "paused" ? `Tạm dừng quét từ ${since}` : `Chờ quét lại. Nội dung là của ${since}`;
}
