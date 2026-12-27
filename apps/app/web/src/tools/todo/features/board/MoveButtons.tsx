import { IconArrow } from "../../../../shared/ui/Icons.tsx";
import type { Spot } from "./api.ts";
import { todoCopy } from "./copy.ts";
import type { MoveWay } from "./free-board.ts";
import menu from "./ActionRow.module.css";
import { MENU_ICON_12, MenuItem } from "./TaskArrange.tsx";

/** Dời sticky bằng nút trên bảng tự do (159): chỗ tới của từng hướng, `null` = đang ở mép. */
export interface StickyMove {
  readonly targets: Readonly<Record<MoveWay, Spot | null>>;
  readonly go: (spot: Spot) => void;
}

const WAYS: ReadonlyArray<readonly [MoveWay, string]> = [
  ["left", todoCopy.moveLeft],
  ["right", todoCopy.moveRight],
  ["up", todoCopy.moveUp],
  ["down", todoCopy.moveDown],
];

/** Hai hàng mục. Không bao giờ báo bận: mỗi lần bấm vào hàng lệnh, giữ phím thì đi liên tục. */
export function MoveButtons({ move }: { readonly move: StickyMove }) {
  return (
    <div className={menu.pairs} data-testid="todo-sticky-move-group">
      {WAYS.map(([way, label]) => {
        const target = move.targets[way];
        return <MenuItem key={way} testId={`todo-sticky-move-${way}`} icon={<IconArrow direction={way} {...MENU_ICON_12} />} label={label} act={target === null ? null : () => move.go(target)} />;
      })}
    </div>
  );
}
