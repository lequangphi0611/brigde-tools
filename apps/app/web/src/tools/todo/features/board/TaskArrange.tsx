import { useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { targetLabel } from "./board-logic.ts";
import type { ShownSticky } from "./board-tree.ts";
import { todoCopy } from "./copy.ts";
import styles from "./TaskArrange.module.css";

/** Sắp xếp và chuyển một việc (146), do sticky tính từ danh sách đang hiện. */
export interface RowArrange {
  /** Đang gửi một lệnh: báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  /** `null` = đang ở đầu (cuối). */
  readonly up: (() => void) | null;
  readonly down: (() => void) | null;
  /** Các sticky khác. */
  readonly targets: readonly ShownSticky[];
  readonly move: (target: ShownSticky) => void;
}

interface ArrangeButtonProps {
  readonly testId: string;
  readonly label: string;
  /** Đang gửi một lệnh sắp xếp hay chuyển. */
  readonly busy: boolean;
  /** `null` = không đi được nữa. */
  readonly act: (() => void) | null;
  readonly variant?: "secondary" | "ghost";
  /** Tên cho trình đọc màn hình khi chữ trên nút lặp lại ở nhiều dòng. */
  readonly ariaLabel?: string;
}

/** Nút sắp xếp: `aria-disabled` chứ không `disabled`, để focus ở lại nút khi đang gửi hay đã tới đầu, cuối. */
export function ArrangeButton({ testId, label, busy, act, variant = "secondary", ariaLabel }: ArrangeButtonProps) {
  return (
    <span className={busy ? styles.busy : act === null ? styles.limit : undefined}>
      <Button data-testid={testId} variant={variant} aria-label={ariaLabel} aria-disabled={busy || act === null} onClick={() => (busy ? undefined : act?.())}>
        {label}
      </Button>
    </span>
  );
}

/** "Đưa vào Hôm nay" / "Bỏ khỏi Hôm nay" của một việc trong sticky (147). */
export interface RowToday {
  /** Đang gửi một lệnh: báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  readonly chosen: boolean;
  /** Số thứ tự trong Hôm nay; `null` = không có dấu. */
  readonly rank: number | null;
  readonly toggle: () => void;
}

/** "Lên", "Xuống" của một việc. */
export function ArrangeButtons({ arrange }: { readonly arrange: RowArrange }) {
  return (
    <>
      <ArrangeButton testId="todo-task-up" label={todoCopy.up} busy={arrange.busy} act={arrange.up} />
      <ArrangeButton testId="todo-task-down" label={todoCopy.down} busy={arrange.busy} act={arrange.down} />
    </>
  );
}

/** "Mở sticky con" của một việc (157). */
export interface RowOpener {
  /** Đang gửi một lệnh: báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  readonly open: () => void;
}

/** "Lên trước", "Xuống sau" của một sticky: một hàng riêng dưới các nút khác; `inline` (sticky con) thì chung hàng. */
export function StickyArrangeButtons({ arrange, inline = false }: { readonly arrange: Pick<RowArrange, "busy" | "up" | "down">; readonly inline?: boolean }) {
  const buttons = (
    <>
      <ArrangeButton testId="todo-sticky-up" label={todoCopy.stickyUp} busy={arrange.busy} act={arrange.up} />
      <ArrangeButton testId="todo-sticky-down" label={todoCopy.stickyDown} busy={arrange.busy} act={arrange.down} />
    </>
  );
  return inline ? buttons : <div className={styles.sticky}>{buttons}</div>;
}

/** Chọn sticky rồi mới bấm "Chuyển": phím mũi tên trên `<select>` đang đóng đổi giá trị ngay nên không chuyển lúc đổi lựa chọn. */
export function MoveControl({ title, arrange }: { readonly title: string; readonly arrange: RowArrange }) {
  const [chosen, setChosen] = useState("");
  const target = arrange.targets.find((s) => String(s.id) === chosen);
  return (
    <div className={styles.move}>
      <select className={`${styles.select} t-body`} data-testid="todo-task-move-target" aria-label={todoCopy.moveSelectLabel(title)} value={target ? chosen : ""} onChange={(event) => setChosen(event.target.value)}>
        <option value="">{todoCopy.moveTo}</option>
        {arrange.targets.map((sticky) => (
          <option key={sticky.id} value={sticky.id}>
            {targetLabel(sticky)}
          </option>
        ))}
      </select>
      <span className={arrange.busy ? styles.busy : undefined}>
        <Button data-testid="todo-task-move" disabled={target === undefined} aria-disabled={arrange.busy || undefined} onClick={() => (target && !arrange.busy ? arrange.move(target) : undefined)}>
          {todoCopy.move}
        </Button>
      </span>
    </div>
  );
}
