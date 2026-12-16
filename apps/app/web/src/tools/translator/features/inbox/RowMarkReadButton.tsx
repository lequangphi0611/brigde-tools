import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconCheck } from "../../../../shared/ui/Icons.tsx";

interface RowMarkReadButtonProps {
  readonly busy: boolean;
  readonly onMark: () => void;
}

/**
 * Nút icon "Đánh dấu đã đọc" của dòng chưa đọc (anh em của link, không nằm trong `<a>`). Nằm trong vùng `.action` của `IssueRow`, trước
 * nút Ghim (111); mutation và câu lỗi do `IssueRow` giữ để lỗi là anh em sau `.action`.
 */
export function RowMarkReadButton({ busy, onMark }: RowMarkReadButtonProps) {
  return (
    <IconButton label="Đánh dấu đã đọc" data-testid="issue-row-mark-read" busy={busy} onClick={onMark}>
      <IconCheck size={16} />
    </IconButton>
  );
}
