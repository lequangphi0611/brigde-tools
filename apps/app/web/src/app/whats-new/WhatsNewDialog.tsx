import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Dialog } from "../../shared/ui/Dialog.tsx";
import { WHATS_NEW_COPY } from "./whats-new-copy.ts";
import { whatsNewView, type ToolNameLike, type WhatsNewBatchDto } from "./whats-new-logic.ts";
import styles from "./WhatsNewDialog.module.css";

const BODY_SELECTOR = '[data-testid="whats-new-body"]';

interface WhatsNewDialogProps {
  readonly batches: readonly WhatsNewBatchDto[];
  readonly tools: readonly ToolNameLike[];
  readonly onClose: () => void;
}

/** Phần tử có thể nhận lại focus sau khi hộp đóng (D-6): còn trong DOM, không bị vô hiệu, không phải `body`. */
function canRestoreFocus(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement) || el === document.body || !el.isConnected) return false;
  return !(el as HTMLElement & { disabled?: boolean }).disabled;
}

/**
 * Hộp "Có gì mới" (126, mục UI của spec): `Dialog` primitive `wide`, focus vào vùng thân (cuộn được ngay bằng phím, Enter lỡ tay không đóng).
 * Mỗi đợt một `section` (ngày `dd/MM/yyyy`), mỗi mục một `li` có nhãn tool và nhãn "Chỉ admin". Phím trong hộp không lan tới listener ở
 * `document` (vd. Esc của panel issue 112): `stopPropagation`; header và thanh nút `tabIndex={-1}` để bấm chuột vào chữ không đẩy focus ra `body` (ngoài vùng chặn phím), không `preventDefault` (để `cancel` của `<dialog>` vẫn chạy). Đóng xong trả focus
 * về phần tử có focus trước khi hộp mở nếu còn dùng được và chưa ai lấy focus.
 */
export function WhatsNewDialog({ batches, tools, onClose }: WhatsNewDialogProps) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const leadId = `${baseId}-lead`;
  const view = useMemo(() => whatsNewView(batches, tools), [batches, tools]);
  // Đọc trong lúc render đầu, trước effect `showModal()` của Dialog.
  const [previousFocus] = useState<Element | null>(() => document.activeElement);

  useEffect(
    () => () => {
      const active = document.activeElement;
      if ((active === null || active === document.body) && canRestoreFocus(previousFocus)) previousFocus.focus({ preventScroll: true });
    },
    [previousFocus],
  );

  const stopKeys = (e: KeyboardEvent<HTMLDivElement>): void => e.stopPropagation();

  return (
    <Dialog testId="whats-new-dialog" labelledBy={titleId} describedBy={leadId} initialFocus={[BODY_SELECTOR]} onDismiss={onClose} wide data-batch-count={String(view.length)}>
      <div className={styles.contents} onKeyDown={stopKeys}>
        <div className={styles.header} tabIndex={-1}>
          <h2 id={titleId} className={`${styles.title} t-title-section`} data-testid="whats-new-title">
            {WHATS_NEW_COPY.title}
          </h2>
          <p id={leadId} className={`${styles.lead} t-meta`} data-testid="whats-new-lead">
            {WHATS_NEW_COPY.lead}
          </p>
        </div>
        <div className={styles.body} data-testid="whats-new-body" tabIndex={0} role="region" aria-label={WHATS_NEW_COPY.bodyLabel}>
          {view.map((batch, b) => {
            const dateId = `${baseId}-batch-${b}`;
            return (
              <section key={`${batch.id}-${b}`} className={styles.batch} data-testid="whats-new-batch" data-batch-id={batch.id} data-date={batch.date} aria-labelledby={dateId}>
                <h3 id={dateId} className={`${styles.date} t-label`} data-testid="whats-new-batch-date">
                  {batch.dateLabel}
                </h3>
                <ul className={styles.items}>
                  {batch.items.map((item, i) => (
                    <li key={i} className={styles.item} data-testid="whats-new-item" data-tool={item.tool} data-audience={item.audience} data-kind={item.kind}>
                      <div className={styles.tags}>
                        <span className={`${styles.chip} t-label`} data-testid="whats-new-item-tool">
                          {item.toolLabel}
                        </span>
                        {item.adminOnly ? (
                          <span className={`${styles.chip} ${styles.admin} t-label`} data-testid="whats-new-item-admin">
                            {WHATS_NEW_COPY.adminOnly}
                          </span>
                        ) : null}
                      </div>
                      <p className={`${styles.text} t-body`} data-testid="whats-new-item-text">
                        {item.text}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <div className={styles.actions} tabIndex={-1}>
          <Button variant="primary" data-testid="whats-new-close" onClick={onClose}>
            {WHATS_NEW_COPY.close}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
