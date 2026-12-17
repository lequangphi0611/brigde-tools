import type { ComponentPropsWithoutRef } from "react";
import styles from "./Switch.module.css";

type SwitchProps = Omit<ComponentPropsWithoutRef<"input">, "className" | "style" | "type" | "role">;

/**
 * Công tắc bật/tắt: `input type="checkbox" role="switch"` vẽ bằng CSS (36×20px; bật: nền `--ai`, núm `--on-ai`; `disabled` mờ). Nhận
 * `checked`, `disabled`, `onChange`, `aria-*`, `data-*`; đặt trong `label` của nơi dùng (tên truy cập, dòng trạng thái có chữ do nơi dùng lo).
 * Dùng ở khối Phạm vi key chung (115) và công tắc Hạn chế của `/admin/projects` (119).
 */
export function Switch(props: SwitchProps) {
  return <input type="checkbox" role="switch" className={styles.switch} {...props} />;
}
