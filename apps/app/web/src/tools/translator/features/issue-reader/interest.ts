import type { InterestDto } from "./api.ts";

/** Copy nút Quan tâm (106, GATE 2). Không dùng chữ "theo dõi" (đó là listen, "Theo dõi lại"). */
export const INTEREST_COPY = {
  /** Chữ trên nút ở mọi trạng thái, cũng là tên truy cập (trạng thái báo bằng `aria-pressed` và sao đặc). */
  label: "Quan tâm",
  tooltipOff: "Báo issue này trên chuông của bạn",
  tooltipOn: "Bỏ quan tâm",
  assignedNote: "Issue đang assign cho bạn nên vẫn được báo trên chuông.",
  error: "Không đổi được Quan tâm, hãy thử lại.",
} as const;

export interface InterestControlView {
  readonly state: "on" | "off";
  /** Giá trị `aria-pressed`. */
  readonly pressed: boolean;
  readonly tooltip: string;
  /** Issue đang assign cho người xem: hiện ghi chú `issue-interest-assigned` (cả on và off). */
  readonly assignedNote: boolean;
  /** Thân `PUT` khi bấm: on → Bỏ quan tâm, off → Quan tâm. */
  readonly nextInterested: boolean;
}

/** Nút Quan tâm theo `interest` của trang issue (106 D-5/D-6): `null`/vắng (chưa khớp, issue chỉ có mốc, server cũ) → không có nút. */
export function interestControlView(interest: InterestDto | null | undefined): InterestControlView | null {
  if (interest === null || interest === undefined) return null;
  return {
    state: interest.on ? "on" : "off",
    pressed: interest.on,
    tooltip: interest.on ? INTEREST_COPY.tooltipOn : INTEREST_COPY.tooltipOff,
    assignedNote: interest.reasons.includes("assigned"),
    nextInterested: !interest.on,
  };
}
