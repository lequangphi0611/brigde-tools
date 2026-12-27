import { useLayoutEffect, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconClock, IconFlag } from "../../../../shared/ui/Icons.tsx";
import { todoCopy } from "./copy.ts";
import { dueView } from "./signal-logic.ts";
import type { GroupView } from "./suggestion-list.ts";
import { daysSinceMarked, refKey, type Candidate, type SuggestionGroup } from "./suggestions.ts";
import styles from "./TodaySuggestions.module.css";

export interface SuggestionGroupView {
  readonly group: SuggestionGroup;
  readonly view: GroupView;
}

interface TodaySuggestionsProps {
  /** Ngày hôm nay theo server. */
  readonly day: string;
  readonly groups: readonly SuggestionGroupView[];
  readonly busy: boolean;
  readonly onAdd: (candidate: Candidate, group: SuggestionGroup, index: number) => void;
  readonly onExpand: (group: SuggestionGroup) => void;
  /** "Chọn" đang giữ focus bị gỡ (thành dòng giữ chỗ, hay rời danh sách). */
  readonly onFocusLost: (group: SuggestionGroup, index: number) => void;
}

const TITLES: Record<SuggestionGroup, string> = { soon: todoCopy.suggestSoon, important: todoCopy.suggestImportant };

const titleId = (group: SuggestionGroup): string => `todo-suggestion-title-${group}`;

/** Lý do gợi ý: hạn trước, "Quan trọng" sau; nhóm chưa có hạn thì tuổi của cờ. */
function Reason({ day, candidate }: { readonly day: string; readonly candidate: Candidate }) {
  if (candidate.due === null) {
    const days = daysSinceMarked(day, candidate.importantAt);
    return (
      <span className={styles.reason} data-testid="todo-suggestion-reason">
        {days === 0 ? todoCopy.markedToday : todoCopy.markedAgo(days)}
      </span>
    );
  }
  const due = dueView(day, candidate.due);
  return (
    <span className={styles.reason} data-testid="todo-suggestion-reason">
      <span className={styles.part} data-strong={due.overdue || due.today || undefined} title={due.title ?? undefined}>
        {due.overdue ? <IconClock size={12} /> : null}
        {due.text}
      </span>
      {candidate.important ? (
        <span className={styles.part} data-strong>
          <IconFlag />
          {todoCopy.important}
        </span>
      ) : null}
    </span>
  );
}

/** Nút "Chọn". Cleanup của layout effect chạy trước khi nút rời trang, nên còn biết nó có đang giữ focus. */
function AddButton({ title, busy, onAdd, onFocusLost }: { readonly title: string; readonly busy: boolean; readonly onAdd: () => void; readonly onFocusLost: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const lost = useRef(onFocusLost);
  lost.current = onFocusLost;
  useLayoutEffect(() => {
    const node = ref.current!;
    return () => {
      if (node.contains(document.activeElement)) lost.current();
    };
  }, []);
  return (
    <span ref={ref} className={`${styles.add} ${busy ? styles.busy : ""}`}>
      {/* `aria-disabled` chứ không `disabled`: focus ở lại nút khi đang gửi. */}
      {/* `detail > 1`: lần bấm sau của bấm đúp, lúc đó danh sách đã dịch và con trỏ nằm trên việc khác. Bàn phím là 0. */}
      <Button data-testid="todo-suggestion-add" variant="ghost" aria-label={todoCopy.suggestChooseLabel(title)} aria-disabled={busy} onClick={(event) => (busy || event.detail > 1 ? undefined : onAdd())}>
        {todoCopy.suggestChoose}
      </Button>
    </span>
  );
}

/** Khu gợi ý (151a): hai nhóm việc đáng đưa vào Hôm nay. Chỉ vẽ; danh sách và trạng thái ở `TodayArea`. */
export function TodaySuggestions({ day, groups, busy, onAdd, onExpand, onFocusLost }: TodaySuggestionsProps) {
  return (
    <section className={styles.area} data-testid="todo-suggestions" aria-label={todoCopy.suggestAreaLabel}>
      {groups.map(({ group, view }) => (
        <div key={group} className={styles.group} data-testid="todo-suggestion-group" data-group={group}>
          <div className={styles.head}>
            {/* `title`: tên nhóm bị cắt ở cột hẹp. */}
            <h3 className={`${styles.heading} t-label`} id={titleId(group)} title={TITLES[group]}>
              {TITLES[group]}
            </h3>
            {view.partial ? (
              <span className="t-meta" data-testid="todo-suggestion-count">
                {todoCopy.suggestCount(view.shown, view.total)}
              </span>
            ) : null}
            {view.expandable ? (
              <span className={styles.expand}>
                <Button variant="ghost" size="compact" data-testid="todo-suggestion-expand" aria-expanded={!view.partial} aria-describedby={titleId(group)} onClick={() => onExpand(group)}>
                  {view.partial ? todoCopy.suggestShowAll(view.total) : todoCopy.suggestCollapse}
                </Button>
              </span>
            ) : null}
          </div>
          <ul className={styles.list}>
            {view.rows.map((row, index) => {
              if (row.kind === "gone") {
                return (
                  <li key={refKey(row.ref)} className={`${styles.gone} t-meta`} data-testid="todo-suggestion-gone">
                    {todoCopy.suggestGone}
                  </li>
                );
              }
              const { ref, title, topic } = row.candidate;
              return (
                <li key={refKey(ref)} className={`${styles.item} t-meta`} data-testid="todo-suggestion" data-kind={ref.kind} data-id={ref.id}>
                  <div className={styles.text}>
                    <span className={styles.title} title={title}>
                      {title}
                    </span>
                    <span className={styles.meta}>
                      <Reason day={day} candidate={row.candidate} />
                      <span className={styles.topic} data-testid="todo-suggestion-topic" data-color={topic.color} title={topic.name}>
                        {topic.name}
                      </span>
                    </span>
                  </div>
                  <AddButton title={title} busy={busy} onAdd={() => onAdd(row.candidate, group, index)} onFocusLost={() => onFocusLost(group, index)} />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
