import { barsOf } from "./usage-logic.ts";
import styles from "./UsagePage.module.css";

const WIDTH = 150;
const HEIGHT = 19;
const BASE = HEIGHT - 1;

/** Số lượt của 30 ngày, hôm nay ở bên phải. Chỉ để nhìn (`aria-hidden`): chữ của ô đã nói lần cuối và số ngày. */
export function UsageBars({ uses }: { readonly uses: readonly number[] }) {
  const bars = barsOf(uses);
  if (bars === null) return null;
  return (
    <svg className={styles.bars} width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      <rect className={styles.axis} x={0} y={BASE} width={WIDTH} height={1} />
      {bars.map((bar) => (
        <rect key={bar.x} className={styles.bar} x={bar.x} y={BASE - bar.height} width={3} height={bar.height} />
      ))}
    </svg>
  );
}
