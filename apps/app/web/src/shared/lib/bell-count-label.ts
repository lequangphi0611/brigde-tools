/** Nhãn huy hiệu chuông: `null` khi không có gì chưa đọc; từ 100 trở lên hiện "99+". */
export function bellCountLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

/** Câu mô tả cho trình đọc màn hình (số thật, kể cả khi huy hiệu hiện "99+"). */
export function bellDescription(count: number): string {
  return count > 0 ? `${count} issue chưa đọc` : "Không có issue chưa đọc";
}

/** Câu chuông rỗng mặc định (006b, khoá ở e2e). */
export const BELL_EMPTY_TEXT = "Không có issue chưa đọc.";

/** Câu `bell-empty`: câu riêng của tool nếu có (105: đã khớp), không thì câu mặc định. */
export function bellEmptyText(data: { readonly emptyText?: string }): string {
  return data.emptyText ?? BELL_EMPTY_TEXT;
}
