/**
 * Khoá phía client của form tạo sticky, gắn với đúng cặp (tên, màu): gửi lại sau lỗi dùng khoá cũ (không thành hai sticky, không bị báo
 * trùng tên), đổi tên hay màu thì khoá mới. `sticky_deleted`: sticky của khoá đã bị xoá, giữ khoá thì lần bấm nào cũng lỗi.
 */
export function createStickyKey(newKey: () => string) {
  let held: { readonly signature: string; readonly key: string } | null = null;
  return {
    take(name: string, color: number): string {
      const signature = JSON.stringify([name, color]);
      if (held?.signature !== signature) held = { signature, key: newKey() };
      return held.key;
    },
    failed(code: string): void {
      if (code === "sticky_deleted") held = null;
    },
  };
}
