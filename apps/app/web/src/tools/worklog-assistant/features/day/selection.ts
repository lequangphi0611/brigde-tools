/** Chọn dòng ở bảng "đã log" (204). Lựa chọn theo id worklog; id không còn trong bảng thì không tính. */

export function selectedOf<T extends { readonly id: string }>(worklogs: readonly T[], ids: ReadonlySet<string>): readonly T[] {
  return worklogs.filter((w) => ids.has(w.id));
}

export function headerState(selected: number, total: number): { readonly checked: boolean; readonly indeterminate: boolean } {
  return { checked: total > 0 && selected === total, indeterminate: selected > 0 && selected < total };
}

export function toggled(ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** Tên checkbox của dòng: "Chọn SM-1, Sửa form"; không có mô tả thì dùng tiêu đề ticket. */
export function rowName(w: { readonly issueKey: string; readonly issueSummary: string | null; readonly description?: string }): string {
  const text = (w.description ?? w.issueSummary ?? "").replace(/\s+/g, " ").trim();
  return text === "" ? `Chọn ${w.issueKey}` : `Chọn ${w.issueKey}, ${text}`;
}
