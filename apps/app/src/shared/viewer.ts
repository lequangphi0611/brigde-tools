/** Người xem (048, D-1): ai đang gửi request; chuỗi mờ. Sau 029 là định danh người dùng của phiên. */
export type ViewerId = string;

/** Người xem cố định khi chưa có đăng nhập (trước 029). */
export const LOCAL_VIEWER: ViewerId = "local";
