/** Một tài khoản dưới mắt context này (224): id và id tool là dữ liệu mờ từ Identity & Access. */
export interface Account {
  readonly userId: number;
  readonly username: string;
  readonly isAdmin: boolean;
  readonly locked: boolean;
  /** Quyền tool đã lưu và lần được cấp gần nhất (ISO UTC). Admin có mọi tool ngầm định nên luôn rỗng. */
  readonly tools: readonly { readonly tool: string; readonly grantedAt: string }[];
}

/**
 * Port: mọi tài khoản kèm quyền tool lúc này (224). Composition root cài bằng Identity & Access (context không import Identity, luật L20).
 * Đồng bộ (SQLite), chỉ đọc, gọi được trong `UnitOfWork.run`.
 */
export interface AccountDirectory {
  /** Mọi tài khoản, kể cả tài khoản đang khoá. */
  list(): readonly Account[];
}
