/** Dải đáy sticky (146 AC-13, 27, 28): quyết chữ từ số đo vùng cuộn. Thuần. */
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
  /** `scrollHeight` của vùng cuộn. */
  readonly contentHeight: number;
  /** Chỗ vùng cuộn có được khi **không** có dải: từ mép trên của nó tới mép dưới bên trong sticky, trừ hàng ở chân sticky con (158). Không phụ thuộc dải đang hiện hay không. */
  readonly roomHeight: number;
  /** Mép dưới của dòng cuối cùng (không tính đệm cuối vùng cuộn). */
  readonly contentBottom: number;
  /** Dòng tiêu đề "Đã xong"; `null` = chưa có việc đã xong. */
  readonly heading: { readonly top: number; readonly bottom: number } | null;
  /** Mép dưới của việc chưa xong cuối cùng; `null` = không còn việc nào. */
  readonly lastOpenBottom: number | null;
}

export function stripState(m: StripMetrics): StripState {
  // Không so với chiều cao vùng cuộn: nó đổi theo chính dải (và không co dưới đệm của nó), làm dải bật tắt liên tục.
  if (m.contentHeight <= m.roomHeight + TOLERANCE) return NO_STRIP;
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
