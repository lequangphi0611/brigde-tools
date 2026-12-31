/** Được đặt focus vào `container` không: focus đang rơi về body hay còn ở trong đó (người dùng chưa đi chỗ khác). */
export const focusStaysIn = (container: HTMLElement | null): boolean =>
  document.activeElement === null || document.activeElement === document.body || container?.contains(document.activeElement) === true;
