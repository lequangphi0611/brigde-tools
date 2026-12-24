/**
 * Thao tác xong chỉ lấy focus khi người dùng chưa chuyển đi nơi khác: focus đang mất (`null`, `body`) hoặc còn trong vùng vừa thao tác
 * (gồm hộp thoại của vùng đó). Đang ở chỗ khác mà giật focus thì chữ gõ hay dán tiếp sẽ vào nhầm ô.
 */
export function mayTakeFocus<T>(active: T | null, body: T, area: { contains(node: T): boolean } | null): boolean {
  return active === null || active === body || area?.contains(active) === true;
}
