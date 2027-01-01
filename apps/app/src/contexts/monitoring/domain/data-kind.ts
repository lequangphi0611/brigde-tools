/** Loại dữ liệu trong DB (228, spec mục Luật). `free`: chỗ trống trong file, không phải dữ liệu. */
export type DataKind = "issue_content" | "issue_translation" | "translation_cache" | "issue_list" | "personal" | "metrics" | "other" | "free";

export interface KindSize {
  readonly kind: DataKind;
  readonly bytes: number;
}

const STORED: readonly Exclude<DataKind, "free">[] = ["issue_content", "issue_translation", "translation_cache", "issue_list", "personal", "metrics", "other"];

/** Đủ mọi loại, loại lớn trước, `free` ở cuối. Phần không thuộc bảng nào thì vào `other`, để tổng luôn bằng cỡ file. */
export function sizeByKind(
  { totalBytes, freeBytes, tables }: { readonly totalBytes: number; readonly freeBytes: number; readonly tables: readonly { readonly table: string; readonly bytes: number }[] },
  kindOf: (table: string) => Exclude<DataKind, "free">,
): KindSize[] {
  const sizes = new Map(STORED.map((kind) => [kind, 0]));
  const add = (kind: Exclude<DataKind, "free">, bytes: number): void => void sizes.set(kind, sizes.get(kind)! + bytes);
  let rest = totalBytes - freeBytes;
  for (const { table, bytes } of tables) {
    add(kindOf(table), bytes);
    rest -= bytes;
  }
  add("other", Math.max(0, rest));
  const stored = [...sizes].map(([kind, bytes]): KindSize => ({ kind, bytes }));
  return [...stored.sort((a, b) => b.bytes - a.bytes), { kind: "free", bytes: freeBytes }];
}
