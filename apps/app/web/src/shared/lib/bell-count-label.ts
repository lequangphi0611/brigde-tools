/** Nhãn huy hiệu chuông: `null` khi không có gì chưa đọc; từ 100 trở lên hiện "99+". */
export function bellCountLabel(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

/** Câu mô tả cho trình đọc màn hình (số thật, kể cả khi huy hiệu hiện "99+"). */
export function bellDescription(count: number): string {
  return count > 0 ? `${count} issue chưa đọc` : "Không có issue chưa đọc";
}
