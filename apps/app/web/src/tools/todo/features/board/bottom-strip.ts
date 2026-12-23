/** Dải đáy sticky (146 AC-13, 27, 28): quyết chữ từ số đo vùng cuộn. Thuần. */
export const STRIP_HEIGHT = 28;
const TOLERANCE = 1;

export interface StripState {
  /** Sticky tràn: dải có mặt, kể cả khi không có chữ. */
  readonly overflow: boolean;
  /** "Đã xong (n)" và hướng sẽ cuộn tới tiêu đề; `null` = không hiện. */
  readonly done: "up" | "down" | null;
  /** "Còn việc bên dưới". */
  readonly more: boolean;
}

export const NO_STRIP: StripState = { overflow: false, done: null, more: false };

export interface StripMetrics {
  /** Mép trên, mép dưới phần nhìn thấy của vùng cuộn. */
  readonly viewTop: number;
  readonly viewBottom: number;
  /** `scrollHeight` và `clientHeight` của vùng cuộn. */
  readonly contentHeight: number;
  readonly viewHeight: number;
  /** Dải đang chiếm chỗ lúc đo. */
  readonly stripShown: boolean;
  /** Mép dưới của dòng cuối cùng (không tính đệm cuối vùng cuộn). */
  readonly contentBottom: number;
  /** Dòng tiêu đề "Đã xong"; `null` = chưa có việc đã xong. */
  readonly heading: { readonly top: number; readonly bottom: number } | null;
  /** Mép dưới của việc chưa xong cuối cùng; `null` = không còn việc nào. */
  readonly lastOpenBottom: number | null;
}

export function stripState(m: StripMetrics): StripState {
  // So với chiều cao **chưa trừ dải**, nếu không chính dải làm sticky tràn rồi bật tắt liên tục.
  if (m.contentHeight <= m.viewHeight + (m.stripShown ? STRIP_HEIGHT : 0) + TOLERANCE) return NO_STRIP;
  const below = (bottom: number): boolean => bottom > m.viewBottom + TOLERANCE;
  const { heading } = m;
  const headingBelow = heading !== null && below(heading.bottom);
  const headingAbove = heading !== null && heading.top < m.viewTop - TOLERANCE;
  const openBelow = m.lastOpenBottom !== null && below(m.lastOpenBottom);
  return {
    overflow: true,
    done: headingBelow ? "down" : headingAbove ? "up" : null,
    // Mọi việc chưa xong đã hiện mà tiêu đề còn ở dưới: phần bên dưới chỉ là việc đã xong, "Đã xong (n)" đã nói đủ.
    more: below(m.contentBottom) && !(headingBelow && !openBelow),
  };
}

export const sameStrip = (a: StripState, b: StripState): boolean => a.overflow === b.overflow && a.done === b.done && a.more === b.more;
