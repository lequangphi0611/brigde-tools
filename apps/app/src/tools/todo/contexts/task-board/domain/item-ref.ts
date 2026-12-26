/** Tham chiếu {loại, id} tới một việc (147), dùng chung cho Hôm nay và tín hiệu ưu tiên (150a). Hiện chỉ có `task`; 149, 150b thêm `issue` (id chuỗi). */
export interface ItemRef {
  readonly kind: "task";
  readonly id: number;
}

export const sameRef = (a: ItemRef, b: ItemRef): boolean => a.kind === b.kind && a.id === b.id;
