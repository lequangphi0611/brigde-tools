/** Giữ khoá có đếm: nhiều lệnh chồng trên một khoá thì khoá còn tới khi lệnh cuối nhả. */
export function heldKeys(): { readonly hold: (key: string) => () => void; readonly has: (key: string) => boolean } {
  const counts = new Map<string, number>();
  return {
    has: (key) => counts.has(key),
    /** Trả hàm nhả của đúng lần giữ này. */
    hold(key) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return () => {
        const left = counts.get(key)! - 1;
        if (left === 0) counts.delete(key);
        else counts.set(key, left);
      };
    },
  };
}
