/** Focus lúc panel đổi issue (112 D-5): nằm ở đâu so với panel và dòng danh sách. */
export interface PanelFocusSnapshot {
  /** Focus nằm trong panel (gốc hoặc con). */
  readonly inPanel: boolean;
  /** Focus đã rơi (`body` hoặc không có phần tử nào), vd. phần tử đang focus vừa bị gỡ khỏi DOM. */
  readonly lost: boolean;
  /** `data-issue-id` của dòng danh sách chứa phần tử đang focus (ngoài panel), hoặc null. */
  readonly rowIssueId: string | null;
}

/**
 * Khi panel đang mở và đổi sang issue `issueId`: có dời focus vào gốc panel không (112 D-5)?
 * Có khi người dùng vừa mở issue đó từ chính dòng của nó (bấm/Enter link dòng, "Tải nội dung": focus nằm trên dòng của issue mới),
 * hoặc focus đã rơi (`body`). Không khi focus đang ở panel, hoặc ở chỗ khác của danh sách (j/k khi focus ở dòng khác: focus giữ nguyên).
 */
export function focusPanelOnIssueChange(focus: PanelFocusSnapshot, issueId: string): boolean {
  if (focus.inPanel) return false;
  if (focus.lost) return true;
  return focus.rowIssueId === issueId;
}

/** Link của dòng danh sách ứng với issue (Inbox, Backlog, Hàng đợi đều đặt `data-issue-id` trên dòng), hoặc null. */
export function rowLinkOf(root: ParentNode, issueId: string): HTMLElement | null {
  const rows = Array.from(root.querySelectorAll<HTMLElement>("[data-issue-id]"));
  for (const row of rows) {
    if (row.dataset["issueId"] === issueId) return row.querySelector<HTMLElement>("a");
  }
  return null;
}
