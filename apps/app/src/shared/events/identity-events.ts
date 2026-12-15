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

/**
 * (103, ADR-0048) Một tài khoản vừa được tạo (thiết lập admin lần đầu, link mời, route harness tạo tài khoản). Phát trong transaction
 * của use case tạo tài khoản. Tracking nghe để ghi mốc đọc của người xem mới. Admin mặc định của harness không phát.
 */
export interface AccountCreated {
  readonly type: "AccountCreated";
  readonly userId: number;
  /** Người xem (ADR-0029) của tài khoản, dạng `user:<id>`. */
  readonly viewerId: string;
  readonly role: "admin" | "member";
  readonly occurredAt: string;
}

export type IdentityEvent = FirstAdminCreated | AccountCreated;
