import { checkTaskTitle, MAX_OPEN_TASKS } from "./board-logic.ts";

/** Dán nhiều dòng vào ô ghi nhanh (146): tách và kiểm trước khi hỏi. Thuần. */
export interface PasteLine {
  /** Số dòng trong đoạn dán gốc (từ 1, kể cả dòng trống), để tìm lại được. */
  readonly line: number;
  readonly title: string;
}

export type PasteCheck =
  | { readonly kind: "ok"; readonly titles: readonly string[] }
  | { readonly kind: "too_long"; readonly line: number; readonly length: number }
  | { readonly kind: "no_room"; readonly room: number; readonly count: number };

/** `null` = tối đa một dòng có chữ: để trình duyệt dán như bình thường. */
export function splitPaste(text: string): PasteLine[] | null {
  const lines = text.split(/\r\n|\r|\n/).flatMap((raw, index) => {
    const checked = checkTaskTitle(raw);
    if (checked.kind === "empty") return [];
    // Dòng quá dài giữ nguyên chữ gốc; `checkPaste` đếm lại để nói đúng độ dài.
    return [{ line: index + 1, title: checked.kind === "ok" ? checked.text : raw }];
  });
  return lines.length < 2 ? null : lines;
}

/** Số việc còn ghi thêm được; `openCount` gồm cả dòng đang lưu và chưa lưu. */
export const pasteRoom = (openCount: number): number => Math.max(0, MAX_OPEN_TASKS - openCount);

export function checkPaste(lines: readonly PasteLine[], room: number): PasteCheck {
  for (const { line, title } of lines) {
    const checked = checkTaskTitle(title);
    if (checked.kind === "too_long") return { kind: "too_long", line, length: checked.length };
  }
  if (lines.length > room) return { kind: "no_room", room, count: lines.length };
  return { kind: "ok", titles: lines.map((l) => l.title) };
}
