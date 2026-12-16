/** Trễ thêm sau 00:00 để chắc chắn đồng hồ đã sang ngày khi timer chạy. */
export const LOCAL_MIDNIGHT_SLACK_MS = 50;

const dayKeyOf = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Số ms từ `now` tới 00:00:00 kế tiếp theo múi giờ trình duyệt (đúng cả ngày đổi giờ mùa hè). */
export function msUntilNextLocalMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/**
 * Gọi `onTick` mỗi khi đồng hồ trình duyệt sang ngày mới (nửa đêm địa phương), cho tới khi gọi hàm dừng trả về.
 * Timer chạy mà ngày chưa đổi (đồng hồ lệch) thì không báo, chỉ hẹn lại. Máy ngủ qua đêm: timer chạy trễ khi thức, báo lúc đó.
 * `renderedAt` là lúc component render (mặc định: lúc gọi); nếu tới lúc gọi đã sang ngày khác thì báo ngay.
 */
export function startLocalDayTicks(onTick: () => void, renderedAt: Date = new Date()): () => void {
  let day = dayKeyOf(renderedAt);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (): void => {
    const delay = dayKeyOf(new Date()) === day ? msUntilNextLocalMidnight(new Date()) + LOCAL_MIDNIGHT_SLACK_MS : 0;
    timer = setTimeout(() => {
      const today = dayKeyOf(new Date());
      if (today !== day) {
        day = today;
        onTick();
      }
      schedule();
    }, delay);
  };
  schedule();
  return () => {
    if (timer !== undefined) clearTimeout(timer);
  };
}
