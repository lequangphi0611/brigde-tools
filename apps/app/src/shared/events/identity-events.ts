/**
 * Event của context Identity & Access (029, published language, ADR-0011). Chỉ chứa ID và thời điểm.
 * Ở kernel vì tool (Tracking của translator) được nghe event nền tảng mà không import `contexts/`.
 */
export interface FirstAdminCreated {
  readonly type: "FirstAdminCreated";
  readonly userId: number;
  /** Người xem (ADR-0029) của admin đầu tiên, dạng `user:<id>`. */
  readonly viewerId: string;
  readonly occurredAt: string;
}

export type IdentityEvent = FirstAdminCreated;
