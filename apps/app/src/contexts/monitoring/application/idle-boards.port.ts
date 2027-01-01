import type { VnDate } from "../../../shared/vn-date.ts";

/** Một board app vẫn quét mà lâu không ai mở (228). */
export interface IdleBoard {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
  /** `false`: board khai trong file cấu hình, không gỡ được từ app. */
  readonly removable: boolean;
  /** `null`: chưa ai mở từ khi app bắt đầu đếm cho board này. */
  readonly lastOpenedOn: VnDate | null;
  readonly idleDays: number;
}

/** Board đang tốn gì; chỉ tính issue không nằm trên board nào khác đang theo dõi. */
export interface IdleBoardCost {
  readonly issues: number;
  /** Cỡ chữ của nội dung và bản dịch. */
  readonly bytes: number;
  /** Số mục AI dịch trong `idleAfterDays` ngày qua. */
  readonly translations: number;
  /** Tên member có quyền xem. */
  readonly members: readonly string[];
}

export interface IdleBoardList<B extends IdleBoard = IdleBoard> {
  /** App biết việc mở board từ ngày này; `null` khi chưa ai mở board nào. */
  readonly countedSince: VnDate | null;
  readonly idleAfterDays: number;
  /** Lâu không mở nhất trước. */
  readonly idle: readonly B[];
}

/** Board đang tạm dừng quét, hoặc chờ quét bù xong (018). */
export interface PausedBoard {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
  readonly removable: boolean;
  readonly scan: {
    readonly state: "on" | "paused" | "catching_up";
    /** Dữ liệu của board cũ từ lúc này. */
    readonly pausedAt: string | null;
    /** Tên admin tạm dừng; `null` khi tài khoản không còn. */
    readonly pausedBy: string | null;
  };
}

export interface BoardWatch extends IdleBoardList<IdleBoard & IdleBoardCost> {
  /** Tạm dừng lâu nhất trước. Không board nào vừa ở đây vừa ở `idle`. */
  readonly paused: readonly (PausedBoard & IdleBoardCost)[];
}

/** Port: board không ai mở (228), board tạm dừng quét (018). Composition root cài bằng translator (context không import tool, luật L20). Đồng bộ, chỉ đọc; gọi ngoài `UnitOfWork.run`. */
export interface IdleBoards {
  list(): IdleBoardList;
  withCosts(): BoardWatch;
}
