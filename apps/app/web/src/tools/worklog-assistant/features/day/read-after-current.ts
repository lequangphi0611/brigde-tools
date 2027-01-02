/**
 * Đọc một query đắt sau khi dữ liệu nguồn vừa đổi (207), như `REREAD_AFTER_IN_FLIGHT`: lần đang chạy có thể bắt đầu trước lúc đổi (và lần tải đầu
 * thì `refetch` không huỷ được), nên đợi nó xong rồi đọc thêm. Nhiều nơi cùng gọi thì chung một lần đọc thêm.
 */
export async function readAfterCurrent(refetch: (options: { readonly cancelRefetch: false }) => Promise<unknown>, fetching: () => boolean): Promise<void> {
  if (fetching()) await refetch({ cancelRefetch: false });
  await refetch({ cancelRefetch: false });
}
