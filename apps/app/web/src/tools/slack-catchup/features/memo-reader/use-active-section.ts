import { useEffect, useState } from "react";

/** Mục đang đọc của mục lục: mục cuối cùng có tiêu đề đã qua một phần ba trên của khung nhìn; ở đầu trang là mục đầu tiên. */
export function useActiveSection(ids: readonly string[]): string | null {
  const key = ids.join(" ");
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const list = key === "" ? [] : key.split(" ");
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const line = window.innerHeight / 3;
      const passed = list.filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line);
      setActive(passed.at(-1) ?? list[0] ?? null);
    };
    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    // `capture`: khung cuộn là phần tử của shell, sự kiện scroll không nổi bọt lên window.
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [key]);
  return active;
}
