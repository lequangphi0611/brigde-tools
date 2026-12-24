import { useCallback, useEffect, useLayoutEffect, useRef, type FocusEvent, type RefObject } from "react";

export interface StickyKeep {
  readonly stickyId: number;
  /** Việc gốc đã xong và không còn việc chưa xong: không có gì giữ thì sticky ẩn. */
  readonly closed: boolean;
  /** Đang giữ thứ chưa lưu: chữ ở ô ghi nhanh, ô sửa, câu hỏi dán, dòng chờ ghi, lần tick đang gửi. */
  readonly holds: boolean;
  readonly onKeep: (stickyId: number, keep: boolean) => void;
}

/**
 * Thẻ báo cho trang là chưa được ẩn (158). Đã giữ lúc sticky đã đóng thì còn phải chờ con trỏ (focus) rời thẻ, để xoá chữ gõ lại không làm thẻ
 * biến mất dưới tay. Báo trong `useLayoutEffect` ở mọi lần vẽ, kể cả khi chưa đóng: bảng từ tab khác tới lúc nào trang cũng đã biết, không gỡ
 * thẻ đang gõ. Trả hàm gắn vào `onBlur` của thẻ.
 */
export function useStickyKeep(section: RefObject<HTMLElement>, { stickyId, closed, holds, onKeep }: StickyKeep): (event: FocusEvent) => void {
  const latched = useRef(false);
  const holding = useRef(holds);

  const release = useCallback((): void => {
    if (!latched.current || holding.current || section.current?.contains(document.activeElement)) return;
    latched.current = false;
    onKeep(stickyId, false);
  }, [section, stickyId, onKeep]);

  useLayoutEffect(() => {
    holding.current = holds;
    if (!closed) latched.current = false;
    else if (holds) latched.current = true;
    onKeep(stickyId, holds || latched.current);
  });
  // Chạy sau các effect trả focus của dòng con (đóng ô sửa đưa focus về ⋯), nên lúc này focus đã ở chỗ mới.
  useEffect(release);
  useLayoutEffect(() => () => onKeep(stickyId, false), [stickyId, onKeep]);

  return (event) => {
    if (event.relatedTarget !== null && section.current?.contains(event.relatedTarget)) return;
    // Lúc `blur` focus chưa tới chỗ mới.
    setTimeout(release, 0);
  };
}
