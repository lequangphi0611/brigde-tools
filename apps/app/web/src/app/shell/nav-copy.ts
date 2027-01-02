/** Chữ của menu (192). */
export const navCopy = {
  brand: "Bridge Tools",
  navLabel: "Điều hướng",
  drawerLabel: "Menu",
  collapse: "Thu gọn menu",
  expand: "Mở rộng menu",
  open: "Mở menu",
  close: "Đóng menu",
  setup: "Thiết lập",
  ops: "Vận hành",
  admin: "Quản trị",
  noTools: "Không có tool",
  shortcut: (mac: boolean) => (mac ? "Cmd+B" : "Ctrl+B"),
  ariaShortcut: (mac: boolean) => (mac ? "Meta+B" : "Control+B"),
} as const;
