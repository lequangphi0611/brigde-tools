import { Button } from "../../../../shared/ui/Button.tsx";
import type { SavedFilterDto } from "./api.ts";
import { canSaveFilter, savedFilterOf, usingSavedFilter, type BacklogFilter } from "./backlog-filter-logic.ts";
import { useSaveBacklogFilter } from "./use-backlog.ts";
import styles from "./BacklogFilters.module.css";

interface SavedFilterBarProps {
  readonly seq: number;
  /** Bộ lọc trên URL (control). */
  readonly filter: BacklogFilter;
  /** Bộ lọc đã lưu của người xem cho board (`null` = chưa lưu). */
  readonly saved: SavedFilterDto | null;
}

/**
 * Hàng "Lưu bộ lọc" của Backlog (135): lưu bộ lọc hiện tại (trừ từ khoá) làm mặc định của board cho người xem; bỏ bộ lọc đã lưu; ghi chú khi
 * đang dùng đúng bộ lọc đã lưu. Mở `/backlog` không có bộ lọc trên URL thì route áp bộ lọc đã lưu (`beforeLoad`).
 */
export function SavedFilterBar({ seq, filter, saved }: SavedFilterBarProps) {
  const mutation = useSaveBacklogFilter();
  const active = usingSavedFilter(filter, saved);
  return (
    <div className={`${styles.bar} ${styles.saved}`} data-testid="backlog-saved-filter">
      {mutation.isPending || canSaveFilter(filter, saved) ? (
        <Button
          variant="secondary"
          data-testid="backlog-save-filter"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate({ project: seq, filter: savedFilterOf(filter) })}
        >
          Lưu bộ lọc
        </Button>
      ) : null}
      {saved !== null ? (
        <Button variant="secondary" data-testid="backlog-clear-saved-filter" disabled={mutation.isPending} onClick={() => mutation.mutate({ project: seq, filter: null })}>
          Bỏ lưu
        </Button>
      ) : null}
      {active ? (
        <span className="t-meta" data-testid="backlog-saved-filter-active">
          Đang dùng bộ lọc đã lưu
        </span>
      ) : null}
      {mutation.isError ? (
        <span className="t-meta" role="alert" data-testid="backlog-save-filter-error">
          Không lưu được bộ lọc, hãy thử lại.
        </span>
      ) : null}
    </div>
  );
}
