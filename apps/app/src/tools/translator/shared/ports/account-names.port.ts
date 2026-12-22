/**
 * Port (116, D-5): tên đăng nhập app của các tài khoản, cho read model Hàng đợi (người yêu cầu job). Translator không import Identity &
 * Access; composition root cài bằng kho tài khoản. Đồng bộ, chỉ đọc, gọi được trong `UnitOfWork.run`.
 */
export interface AccountNames {
  /** Map userId → username cho những id còn tồn tại; id không có (tài khoản không còn) thì vắng. */
  usernamesOf(userIds: readonly number[]): ReadonlyMap<number, string>;
}
