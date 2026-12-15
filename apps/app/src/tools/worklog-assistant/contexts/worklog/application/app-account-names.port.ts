/** Tên đăng nhập app của các tài khoản (089 D-4, danh sách liên kết cho admin). Do composition root nối tới Identity & Access. */
export interface AppAccountNames {
  /** Map userId → username cho những id còn tồn tại; id không có thì vắng. */
  usernamesOf(userIds: readonly number[]): ReadonlyMap<number, string>;
}
