/** Phần của server HTTP của Node mà `closeHttpServer` cần (khai báo cấu trúc để test bằng bản giả). */
export interface ClosableHttpServer {
  close(): unknown;
  closeIdleConnections?: () => void;
}

/**
 * Đóng server HTTP (052): ngừng nhận kết nối mới và đóng ngay các kết nối keep-alive nhàn rỗi để tắt app không chờ hết
 * keep-alive timeout sau khi trạm đẩy đã đóng các luồng SSE. Kết nối đang xử lý request vẫn được chạy xong.
 */
export function closeHttpServer(server: ClosableHttpServer): void {
  server.close();
  server.closeIdleConnections?.();
}
