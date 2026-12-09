import { useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type KeyboardEvent, type ReactNode } from "react";
import { IconMore } from "./Icons.tsx";
import { IconButton } from "./IconButton.tsx";
import { menuKeyAction, menuOpenKeyAction } from "./menu-keys.ts";
import styles from "./MenuButton.module.css";

interface MenuButtonProps {
  /** Tiền tố id: nút `{idBase}-actions`, menu `{idBase}-menu`. */
  readonly idBase: string;
  /** Tên truy cập của nút ⋯. */
  readonly label: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly buttonTestId?: string;
  readonly menuTestId?: string;
  /** `MenuItem`, `menuItemClass` (cho link) và `MenuSeparator`. */
  readonly children: ReactNode;
}

const items = (menu: HTMLElement | null): HTMLElement[] => (menu === null ? [] : Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')));

/**
 * Nút ⋯ mở menu theo WAI-ARIA menu button. Menu nằm ngay cạnh nút trong DOM (không portal), định vị tuyệt đối bên trái nút (không che nút ⋯ của hàng dưới),
 * tự lật lên (cạnh dưới ngang nút) khi thiếu chỗ phía dưới. Trạng thái mở do cha giữ để cả trang chỉ có một menu mở.
 * Bàn phím: nút: Enter/Space/↓ mở + mục đầu, ↑ mở + mục cuối; menu: ↑/↓ đi vòng, Home/End, Enter/Space chọn, Escape đóng và trả focus nút, Tab đóng.
 * Bấm ra ngoài đóng menu.
 */
export function MenuButton({ idBase, label, open, onOpenChange, buttonTestId, menuTestId, children }: MenuButtonProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  /** Phím mở đang chờ focus mục khi menu hiện (chuột = "Enter": mục đầu). Số mục chỉ biết khi menu đã hiện. */
  const pendingKey = useRef<string | null>(null);
  const [up, setUp] = useState(false);
  const buttonId = `${idBase}-actions`;
  const menuId = `${idBase}-menu`;

  const focusButton = (): void => wrapRef.current?.querySelector<HTMLElement>(`[id="${buttonId}"]`)?.focus();

  useLayoutEffect(() => {
    if (!open) {
      setUp(false);
      return;
    }
    const menu = menuRef.current;
    if (menu !== null) {
      const r = menu.getBoundingClientRect();
      const room = menu.parentElement?.getBoundingClientRect();
      if (r.bottom > window.innerHeight && room !== undefined && room.bottom - r.height > 0) setUp(true);
    }
    if (pendingKey.current !== null) {
      const list = items(menu);
      const a = menuOpenKeyAction(pendingKey.current, list.length);
      if (a !== null) list[a.focus]?.focus();
      pendingKey.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent): void => {
      if (!wrapRef.current?.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, onOpenChange]);

  const onButtonKeyDown = (e: KeyboardEvent): void => {
    if (open) return;
    if (menuOpenKeyAction(e.key, 1) === null) return;
    e.preventDefault();
    pendingKey.current = e.key;
    onOpenChange(true);
  };

  const onMenuKeyDown = (e: KeyboardEvent): void => {
    const list = items(menuRef.current);
    const index = list.indexOf(document.activeElement as HTMLElement);
    const a = menuKeyAction(e.key, Math.max(index, 0), list.length);
    if (a === null) return;
    if (a === "close-tab") {
      focusButton();
      onOpenChange(false);
      return;
    }
    e.preventDefault();
    if (a === "close") {
      focusButton();
      onOpenChange(false);
    } else if (a === "select") {
      (document.activeElement as HTMLElement | null)?.click();
    } else {
      list[a.focus]?.focus();
    }
  };

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <IconButton
        id={buttonId}
        label={label}
        tooltip={false}
        data-testid={buttonTestId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          pendingKey.current = open ? null : "Enter"; // mở bằng chuột: focus mục đầu (mẫu APG)
          onOpenChange(!open);
        }}
        onKeyDown={onButtonKeyDown}
      >
        <IconMore />
      </IconButton>
      {open ? (
        <div id={menuId} ref={menuRef} role="menu" aria-labelledby={buttonId} data-testid={menuTestId} className={`${styles.menu} ${up ? styles.up : ""}`} onKeyDown={onMenuKeyDown}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

export const menuItemClass = styles.item;

/** Mục dạng nút của menu. */
export function MenuItem({ children, ...rest }: Omit<ComponentPropsWithoutRef<"button">, "className" | "style" | "type" | "role" | "tabIndex">) {
  return (
    <button type="button" role="menuitem" tabIndex={-1} className={`${styles.item} t-ui`} {...rest}>
      {children}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className={styles.separator} />;
}
