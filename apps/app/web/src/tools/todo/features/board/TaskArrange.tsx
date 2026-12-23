import { useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import type { StickyDto } from "./api.ts";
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
  readonly targets: readonly StickyDto[];
  readonly move: (target: StickyDto) => void;
}

/** "Lên", "Xuống": `aria-disabled` chứ không `disabled`, để focus ở lại nút khi đang gửi hay đã tới đầu, cuối. */
export function ArrangeButtons({ arrange }: { readonly arrange: RowArrange }) {
  const button = (testId: string, label: string, act: (() => void) | null) => (
    <span className={arrange.busy ? styles.busy : act === null ? styles.limit : undefined}>
      <Button data-testid={testId} aria-disabled={arrange.busy || act === null} onClick={() => (arrange.busy ? undefined : act?.())}>
        {label}
      </Button>
    </span>
  );
  return (
    <>
      {button("todo-task-up", todoCopy.up, arrange.up)}
      {button("todo-task-down", todoCopy.down, arrange.down)}
    </>
  );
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
            {sticky.name}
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
