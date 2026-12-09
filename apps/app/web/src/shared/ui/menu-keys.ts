export type MenuKeyAction = { readonly focus: number } | "close" | "select" | "close-tab" | null;

/** Phím trong menu đang mở (WAI-ARIA menu button): đi vòng ↑/↓, Home/End, Escape đóng, Tab đóng, Enter/Space chọn. */
export function menuKeyAction(key: string, index: number, count: number): MenuKeyAction {
  switch (key) {
    case "ArrowDown": return { focus: (index + 1) % count };
    case "ArrowUp": return { focus: (index - 1 + count) % count };
    case "Home": return { focus: 0 };
    case "End": return { focus: count - 1 };
    case "Escape": return "close";
    case "Tab": return "close-tab";
    case "Enter":
    case " ": return "select";
    default: return null;
  }
}

/** Phím trên nút ⋯ khi menu đang đóng: mở menu và focus mục đầu (hoặc cuối với ↑); phím khác → `null`. */
export function menuOpenKeyAction(key: string, count: number): { readonly focus: number } | null {
  if (key === "Enter" || key === " " || key === "ArrowDown") return { focus: 0 };
  if (key === "ArrowUp") return { focus: count - 1 };
  return null;
}
