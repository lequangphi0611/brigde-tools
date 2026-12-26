import { useState, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconArrow, IconArrowTop, IconMoveInto, IconPlay } from "../../../../shared/ui/Icons.tsx";
import { targetLabel } from "./board-logic.ts";
import type { ShownSticky } from "./board-tree.ts";
import { todoCopy } from "./copy.ts";
import menu from "./ActionRow.module.css";
import styles from "./TaskArrange.module.css";

/** Sắp xếp và chuyển một việc (146), do sticky tính từ danh sách đang hiện. */
export interface RowArrange {
  /** Đang gửi một lệnh: báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  /** `null` = đang ở đầu (cuối). `top` là "Lên đầu" (162). */
  readonly top: (() => void) | null;
  readonly up: (() => void) | null;
  readonly down: (() => void) | null;
  /** Các sticky khác. */
  readonly targets: readonly ShownSticky[];
  readonly move: (target: ShownSticky) => void;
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

/** "Đưa vào Thứ Tư 02/12" / "Bỏ khỏi Thứ Tư 02/12" của một việc chưa xong đã lưu (194). */
export interface RowPlan {
  /** Đang gửi một lệnh: báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  readonly chosen: boolean;
  /** Việc đang ở Hôm nay và chưa có trong kế hoạch: nút có dòng nhắc (197). */
  readonly keepsToday: boolean;
  /** Thứ và ngày của kế hoạch. */
  readonly day: string;
  readonly toggle: () => void;
}

/** Cờ Quan trọng, hạn (150a) và nhãn Đang làm (195) của một việc chưa xong đã lưu. */
export interface RowMark {
  /** Đang gửi một lệnh: mục cờ và Đang làm báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  readonly toggleImportant: () => void;
  readonly toggleDoing: () => void;
}

/** "Mở sticky con" của một việc (157). */
export interface RowOpener {
  /** Đang gửi một lệnh: báo bận, bấm thêm bị bỏ qua. */
  readonly busy: boolean;
  readonly open: () => void;
}

interface MenuItemProps {
  readonly testId: string;
  readonly icon: ReactNode;
  readonly label: string;
  /** Có giá trị ở mục báo bận được: đang gửi một lệnh sắp xếp, chuyển hay Hôm nay. */
  readonly busy?: boolean;
  /** `null` = không làm được (đầu, cuối, bị khoá). */
  readonly act: (() => void) | null;
  readonly describedBy?: string | undefined;
}

/** Một mục của menu ⋯: biểu tượng và chữ. `aria-disabled` chứ không `disabled`, để focus ở lại mục khi đang gửi hay đã tới đầu, cuối. */
export function MenuItem({ testId, icon, label, busy, act, describedBy }: MenuItemProps) {
  return (
    <span className={busy ? menu.busy : act === null ? menu.limit : undefined}>
      <button
        type="button"
        className={`${menu.item} t-ui`}
        data-testid={testId}
        aria-disabled={busy === true || act === null || undefined}
        aria-describedby={describedBy}
        onClick={() => (busy ? undefined : act?.())}
      >
        {icon}
        <span>{label}</span>
      </button>
    </span>
  );
}

/** "Đánh dấu Đang làm" / "Bỏ Đang làm" (195), chung cho sticky và dải Hôm nay. */
export function DoingMenuItem({ testId, doing, busy, act }: { readonly testId: "todo-task-set-doing" | "todo-today-set-doing"; readonly doing: boolean; readonly busy: boolean; readonly act: () => void }) {
  return <MenuItem testId={testId} icon={<IconPlay size={16} strokeWidth={1.3125} off={doing} />} label={doing ? todoCopy.unmarkDoing : todoCopy.markDoing} busy={busy} act={act} />;
}

export const MenuSeparator = () => <div className={menu.separator} />;

/** Biểu tượng 12 vẽ ở cỡ 16 của menu, nét giữ 1,5px. */
export const MENU_ICON_12 = { size: 16, strokeWidth: 1.125 } as const;

/** "Lên đầu", "Lên", "Xuống" chung một hàng (việc, mục trong dải và mục trong khu Ngày mai). */
export function OrderItems({ prefix, busy, top, up, down }: { readonly prefix: "todo-task" | "todo-today" | "todo-plan"; readonly busy: boolean } & Pick<RowArrange, "top" | "up" | "down">) {
  return (
    <div className={menu.order}>
      <MenuItem testId={`${prefix}-top`} icon={<IconArrowTop />} label={todoCopy.top} busy={busy} act={top} />
      <MenuItem testId={`${prefix}-up`} icon={<IconArrow direction="up" {...MENU_ICON_12} />} label={todoCopy.up} busy={busy} act={up} />
      <MenuItem testId={`${prefix}-down`} icon={<IconArrow direction="down" {...MENU_ICON_12} />} label={todoCopy.down} busy={busy} act={down} />
    </div>
  );
}

/** "Lên đầu", rồi "Lên trước", "Xuống sau" của một sticky ở lưới. */
export function StickyOrderItems({ arrange }: { readonly arrange: Pick<RowArrange, "busy" | "top" | "up" | "down"> }) {
  return (
    <>
      <MenuItem testId="todo-sticky-top" icon={<IconArrowTop />} label={todoCopy.top} busy={arrange.busy} act={arrange.top} />
      <div className={menu.pairs}>
        <MenuItem testId="todo-sticky-up" icon={<IconArrow direction="up" {...MENU_ICON_12} />} label={todoCopy.stickyUp} busy={arrange.busy} act={arrange.up} />
        <MenuItem testId="todo-sticky-down" icon={<IconArrow direction="down" {...MENU_ICON_12} />} label={todoCopy.stickyDown} busy={arrange.busy} act={arrange.down} />
      </div>
    </>
  );
}

/** Chọn sticky rồi mới bấm "Chuyển": phím mũi tên trên `<select>` đang đóng đổi giá trị ngay nên không chuyển lúc đổi lựa chọn. */
export function MoveControl({ title, arrange }: { readonly title: string; readonly arrange: RowArrange }) {
  const [chosen, setChosen] = useState("");
  const target = arrange.targets.find((s) => String(s.id) === chosen);
  return (
    <div className={menu.move}>
      <IconMoveInto />
      <select className={`${menu.select} t-ui`} data-testid="todo-task-move-target" aria-label={todoCopy.moveSelectLabel(title)} value={target ? chosen : ""} onChange={(event) => setChosen(event.target.value)}>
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
