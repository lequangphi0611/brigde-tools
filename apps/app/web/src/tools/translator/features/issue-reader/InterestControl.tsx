import { IconStar, IconUser } from "../../../../shared/ui/Icons.tsx";
import { Tooltip } from "../../../../shared/ui/Tooltip.tsx";
import type { InterestDto } from "./api.ts";
import { INTEREST_COPY, interestControlView } from "./interest.ts";
import { useInterest } from "./use-interest.ts";
import styles from "./InterestControl.module.css";

/** Id của ghi chú "đang assign" (`InterestAssignedNote`), nút trỏ tới bằng `aria-describedby`. */
export const INTEREST_ASSIGNED_NOTE_ID = "issue-interest-assigned";

interface InterestControlProps {
  readonly issueId: string;
  readonly interest: InterestDto | null | undefined;
}

/**
 * Nút Quan tâm (106) đầu thanh điều khiển trang issue và panel: chữ cố định "Quan tâm" (tên truy cập), trạng thái bằng `aria-pressed`
 * và sao đặc. Đang gửi: `aria-busy` + `aria-disabled` (không `disabled`, giữ focus). Lỗi: dòng `role=status` ngay trước nút.
 * Không render gì khi `interest` null (chưa khớp GitHub login, issue chỉ có mốc). Đặt `key={issueId}` ở nơi dùng.
 */
export function InterestControl({ issueId, interest }: InterestControlProps) {
  const view = interestControlView(interest);
  const { toggle, pending, failed } = useInterest(issueId);
  if (view === null) return null;
  return (
    <>
      {failed ? (
        <span className={`${styles.error} t-meta`} role="status" data-testid="issue-interest-error">{INTEREST_COPY.error}</span>
      ) : null}
      <Tooltip text={view.tooltip} side="right">
        <button
          type="button"
          className={`${styles.btn} t-ui`}
          data-testid="issue-interest"
          data-state={view.state}
          aria-pressed={view.pressed}
          aria-busy={pending ? "true" : undefined}
          aria-disabled={pending ? "true" : undefined}
          aria-describedby={view.assignedNote ? INTEREST_ASSIGNED_NOTE_ID : undefined}
          onClick={() => {
            if (pending) return;
            toggle(view.nextInterested);
          }}
        >
          <IconStar size={16} />
          <span className={styles.text}>{INTEREST_COPY.label}</span>
        </button>
      </Tooltip>
    </>
  );
}

/** Ghi chú "đang assign" (106) dưới dòng meta của đầu trang: khi `interest.reasons` có `assigned` (cả on và off). */
export function InterestAssignedNote({ interest }: { readonly interest: InterestDto | null | undefined }) {
  const view = interestControlView(interest);
  if (view === null || !view.assignedNote) return null;
  return (
    <p id={INTEREST_ASSIGNED_NOTE_ID} data-testid="issue-interest-assigned" className={`${styles.note} t-meta`}>
      <IconUser size={14} />
      <span>{INTEREST_COPY.assignedNote}</span>
    </p>
  );
}
