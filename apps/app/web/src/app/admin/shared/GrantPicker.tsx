import styles from "./GrantPicker.module.css";

export interface GrantPickerProject {
  readonly id: string;
  /** Chữ chính của lựa chọn. */
  readonly label: string;
  /** `owner/number`; hiện mờ bên phải. Bỏ trống thì không hiện. */
  readonly ref?: string;
}

export interface GrantPickerProps {
  readonly projects: readonly GrantPickerProject[];
  readonly selected: readonly string[];
  readonly onToggle: (projectId: string, on: boolean) => void;
  /** Tiền tố `data-testid` của mỗi lựa chọn: `<tiền tố>-project-option` (màn Link mời: `invite`, màn Thành viên: `member-access`). */
  readonly testIdPrefix: string;
  readonly disabled?: boolean;
}

/** Bộ chọn project dùng chung của khu Quản trị (058 Link mời, 033 Thành viên): danh sách ô chọn, trạng thái do cha giữ. */
export function GrantPicker({ projects, selected, onToggle, testIdPrefix, disabled = false }: GrantPickerProps) {
  return (
    <div className={styles.options}>
      {projects.map((p) => (
        <label key={p.id} className={styles.option} data-testid={`${testIdPrefix}-project-option`} data-project-id={p.id}>
          <input type="checkbox" checked={selected.includes(p.id)} disabled={disabled} onChange={(e) => onToggle(p.id, e.target.checked)} />
          <span className="t-body">{p.label}</span>
          {p.ref !== undefined ? <span className={`${styles.ref} t-meta`}>{p.ref}</span> : null}
        </label>
      ))}
    </div>
  );
}
