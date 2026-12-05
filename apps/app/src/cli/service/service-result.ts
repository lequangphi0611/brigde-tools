/** Kết quả một lệnh `service`: các dòng cần in (stdout) và mã thoát (0 OK, 2 lỗi người dùng sửa được, 1 lỗi hệ thống). */
export interface ServiceResult {
  readonly lines: readonly string[];
  readonly exitCode: 0 | 1 | 2;
}
