import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { pendingDraftsQueryKey } from "../day/index.ts";
import { worklogReminderQueryKey } from "../reminder/index.ts";
import { draftDayQueryKey } from "./api.ts";
import { editRequestOf } from "./edit-request.ts";
import { checksAfterPreview, checksAfterResult, NO_CHECKS } from "./line-check.ts";
import { LogBatchDialog } from "./LogBatchDialog.tsx";

export interface DayLogDialogProps {
  readonly dates: readonly string[];
  readonly onClose: () => void;
  /** Lô đã có kết quả: trang ngày đọc lại worklog của Jira và nháp. */
  readonly onRefresh: () => void;
}

/**
 * Hộp "Log lên Jira" mở thẳng ở trang ngày (192 AC-25): cùng hộp kiểm và xác nhận của trang soạn, chỉ khác chỗ mở. "Sửa dòng này" sang trang
 * soạn đúng ô. Trang ngày nhận component này qua route (feature `day` không import `chat`, vì `chat` đã dùng `day`).
 */
export function DayLogDialog({ dates, onClose, onRefresh }: DayLogDialogProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const checks = useRef(NO_CHECKS);
  return (
    <LogBatchDialog
      dates={dates}
      boardDate={null}
      boardDirty={false}
      onEditLine={(target) => void navigate({ to: "/worklog-assistant/chat", search: { date: target.date }, state: { worklogEditRequest: editRequestOf(target, checks.current) } })}
      onClose={onClose}
      onRefresh={(changed) => {
        for (const day of changed) void client.invalidateQueries({ queryKey: draftDayQueryKey(day), exact: true });
        void client.invalidateQueries({ queryKey: pendingDraftsQueryKey, exact: true });
        void client.invalidateQueries({ queryKey: worklogReminderQueryKey, exact: true });
        onRefresh();
      }}
      onChecked={(preview) => (checks.current = checksAfterPreview(checks.current, preview))}
      onLogged={(sent, result) => (checks.current = checksAfterResult(checks.current, sent, result))}
    />
  );
}
