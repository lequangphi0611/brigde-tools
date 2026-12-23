/** Thứ tự của sticky trên bảng và của việc chưa xong trong sticky (146): theo `(position, id)`. */
export function byPosition(a: { readonly position: number; readonly id: number }, b: { readonly position: number; readonly id: number }): number {
  return a.position - b.position || a.id - b.id;
}
