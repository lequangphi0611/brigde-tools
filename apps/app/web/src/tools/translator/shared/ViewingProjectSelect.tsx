import type { ViewingProjectSelection } from "./use-select-viewing-project.ts";
import styles from "./ViewingProjectSelect.module.css";

interface ViewingProjectOption {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly number: number;
}

interface ViewingProjectSelectProps {
  /** Cũng là `id` và `data-testid` của `<select>`: `inbox-project-select` / `backlog-project-select`. */
  readonly testId: string;
  readonly label: string;
  readonly projects: readonly ViewingProjectOption[];
  /** Project đang xem hiệu lực theo dữ liệu server. */
  readonly selectedSeq: number | undefined;
  /** Kết quả `useSelectViewingProject()` của trang (trang cần `pending` để tạm ẩn danh sách của project cũ). */
  readonly selection: ViewingProjectSelection;
}

const optionLabel = (p: ViewingProjectOption): string => (p.title !== null && p.title.trim() !== "" ? p.title : `${p.owner}/${p.number}`);

/**
 * Bộ chọn project đang xem (048), dùng chung Inbox và Backlog. Chỉ hiện khi có ≥ 2 project xem được. Giá trị lấy từ server
 * (không từ URL); trong lúc `PUT` đang chạy hiện lựa chọn mới và `aria-busy`.
 */
export function ViewingProjectSelect({ testId, label, projects, selectedSeq, selection }: ViewingProjectSelectProps) {
  const { select, pending, pendingSeq, error } = selection;
  if (projects.length < 2) return null;
  const shown = pendingSeq ?? selectedSeq;
  return (
    <div className={styles.group}>
      <label htmlFor={testId} className="t-label">{label}</label>
      <select
        id={testId}
        data-testid={testId}
        className={styles.select}
        value={shown === undefined ? "" : String(shown)}
        aria-busy={pending ? "true" : undefined}
        disabled={pending}
        onChange={(e) => select(Number(e.target.value))}
      >
        {projects.map((p) => (
          <option key={p.seq} value={p.seq}>{optionLabel(p)}</option>
        ))}
      </select>
      {error !== null ? <p className={`${styles.error} t-meta`} role="alert" data-testid="viewing-project-error">{error}</p> : null}
    </div>
  );
}
