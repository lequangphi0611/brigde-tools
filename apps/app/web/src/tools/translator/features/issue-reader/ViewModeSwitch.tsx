import { IconCheck } from "../../../../shared/ui/Icons.tsx";
import type { ViewMode } from "./view-mode.ts";
import styles from "./ViewModeSwitch.module.css";

interface ViewModeSwitchProps {
  readonly mode: ViewMode;
  readonly onChange: (mode: ViewMode) => void;
}

const OPTIONS: ReadonlyArray<{ readonly mode: ViewMode; readonly label: string; readonly testId: string }> = [
  { mode: "parallel", label: "Song song", testId: "view-mode-parallel" },
  { mode: "vi", label: "Chỉ tiếng Việt", testId: "view-mode-vi" },
];

/** Nhóm "Hiển thị" ở thanh trên trang issue: Song song / Chỉ tiếng Việt (segmented, `aria-pressed`). */
export function ViewModeSwitch({ mode, onChange }: ViewModeSwitchProps) {
  return (
    <div className={styles.viewbar}>
      <span className={`${styles.label} t-label`} id="view-mode-label">Hiển thị</span>
      <div className={styles.seg} role="group" aria-labelledby="view-mode-label" data-testid="view-mode">
        {OPTIONS.map((o) => (
          <button key={o.mode} type="button" className={styles.segBtn} aria-pressed={mode === o.mode} data-testid={o.testId} onClick={() => onChange(o.mode)}>
            <IconCheck />
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
