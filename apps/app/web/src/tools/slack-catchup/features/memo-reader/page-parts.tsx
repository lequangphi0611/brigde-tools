import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

/** Giữ Enter không được bấm tiếp nút vừa nhận focus (hay vừa mở lại hộp, gửi lại lệnh xoá). */
export function ignoreRepeatedKey(e: KeyboardEvent): void {
  if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
}

/** Khối sắp bị thay đang giữ focus thì báo để đưa focus đi chỗ khác; không giữ thì không đụng tới. */
export function FocusFallback({ onLost, children }: { readonly onLost: () => void; readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const lost = useRef(onLost);
  lost.current = onLost;
  // Cleanup của layout effect chạy trước khi khối bị gỡ khỏi DOM.
  useLayoutEffect(() => {
    const area = ref.current;
    return () => {
      if (area?.contains(document.activeElement) === true) lost.current();
    };
  }, []);
  return <div ref={ref}>{children}</div>;
}

/** Nhảy trong trang: cuộn tới và focus tiêu đề, không thêm lịch sử trình duyệt, không hoạt ảnh. */
export function jumpTo(id: string): void {
  const target = document.getElementById(id);
  target?.scrollIntoView({ block: "start" });
  target?.focus({ preventScroll: true });
}
