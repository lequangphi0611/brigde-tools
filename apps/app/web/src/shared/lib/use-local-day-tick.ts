import { useEffect, useRef, useState } from "react";
import { startLocalDayTicks } from "./local-day-tick.ts";

/**
 * Render lại component mỗi khi trình duyệt sang ngày mới (nửa đêm địa phương), để nhãn theo ngày ("Hôm nay", "Hôm qua")
 * đúng mà không tải lại trang (108 D-5). Trả số lần đã sang ngày; component đọc `new Date()` khi render.
 */
export function useLocalDayTick(): number {
  const [tick, setTick] = useState(0);
  const firstRenderAt = useRef(new Date());
  useEffect(() => startLocalDayTicks(() => setTick((t) => t + 1), firstRenderAt.current), []);
  return tick;
}
