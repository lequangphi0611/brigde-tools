import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconEyeOff } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { TRANSLATE_NOW_CLOSED_NOTE } from "./translate-now.ts";

interface UnlistenedNoticeProps {
  /** Có nút "Dịch ngay" đang hiện: thêm câu nhắc. */
  readonly canTranslateNow: boolean;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly onRelisten: () => void;
}

/** Hộp "Không theo dõi" (006b): issue đã huỷ dịch, kèm "Theo dõi lại". */
export function UnlistenedNotice({ canTranslateNow, pending, failed, onRelisten }: UnlistenedNoticeProps) {
  const isAdmin = useIsAdmin();
  return (
    <Notice
      role="note"
      testId="issue-unlistened"
      actions={
        !isAdmin ? undefined : (
        <>
          <Button data-testid="issue-relisten" disabled={pending} aria-busy={pending ? "true" : undefined} onClick={onRelisten}>
            Theo dõi lại
          </Button>
          <span role="status" className="t-meta">{pending ? "Đang gửi…" : ""}</span>
        </>
        )
      }
    >
      <div>
        <StatusBadge tone="neutral">
          <IconEyeOff />
          Không theo dõi
        </StatusBadge>
      </div>
      <p>
        {isAdmin
          ? "Bạn đã huỷ dịch issue này. App vẫn tải nội dung mới từ GitHub nhưng không tự dịch và không báo."
          : "Issue này đang tạm ngừng dịch. Nội dung mới từ GitHub vẫn được tải nhưng không được dịch."}
      </p>
      {canTranslateNow ? <p className="t-meta">{TRANSLATE_NOW_CLOSED_NOTE}</p> : null}
      {failed && !pending ? <p role="status" className="t-meta" data-testid="issue-relisten-error">Không theo dõi lại được, hãy thử lại.</p> : null}
    </Notice>
  );
}

/** Câu xác nhận sau "Theo dõi lại": nhận focus (hộp cũ vừa biến mất). */
export function RelistenDone() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} role="status" data-testid="issue-relisten-done">
      <Notice>
        <div>
          <StatusBadge tone="ok">Đang theo dõi</StatusBadge>
        </div>
        <p>Từ giờ nội dung mới của issue này sẽ được dịch và báo như bình thường.</p>
      </Notice>
    </div>
  );
}

/** Hộp báo hàng đợi đang tạm dừng trên trang issue (role `note`, không phải alert). */
export function QueuePausedNote() {
  const isAdmin = useIsAdmin();
  // Hàng đợi chỉ admin xem được (061): member không có link /queue.
  if (!isAdmin) {
    return (
      <Notice role="note" testId="issue-queue-paused">
        <div>
          <StatusBadge tone="neutral">Tạm dừng</StatusBadge>
        </div>
        <p>
          <strong>Hàng đợi dịch đang tạm dừng.</strong> Admin bật lại thì bản dịch mới sẽ tiếp tục.
        </p>
      </Notice>
    );
  }
  return (
    <Notice role="note" testId="issue-queue-paused">
      <div>
        <StatusBadge tone="neutral">Tạm dừng</StatusBadge>
      </div>
      <p>
        <strong>Hàng đợi dịch đang tạm dừng.</strong> Nội dung “Đang chờ dịch” sẽ được dịch khi bạn bật lại ở trang <Link to="/queue">Hàng đợi</Link>.
      </p>
    </Notice>
  );
}
