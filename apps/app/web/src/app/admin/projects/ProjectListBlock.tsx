import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { Switch } from "../../../shared/ui/Switch.tsx";
import { CloseRuleDialog, closeRuleCopy } from "../../../tools/translator/features/close-rule/index.ts";
import { ProjectRemoveDialog, type ProjectRemoved } from "../../../tools/translator/features/project-removal/index.ts";
import { listCopy, restrictedDefault } from "./project-list-copy.ts";
import {
  addedByView,
  markNewSeqs,
  projectListState,
  projectManageQueryKey,
  projectName,
  restrictedView,
  rowActions,
  rowIsNew,
  selfGrantsView,
  sourceLine,
  type ProjectManageRowDto,
  type SelfGrantItemView,
} from "./project-list-logic.ts";
import { useMarkProjectsSeen, useProjectManage, useProjectRestricted } from "./use-project-manage.ts";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import styles from "./ProjectListBlock.module.css";

type FocusTarget = { readonly to: "heading" } | { readonly to: "remove" | "close-rule"; readonly seq: number };

/**
 * Khối "Board đang theo dõi" của `/admin/projects` (120a UI-2): bảng board (thẻ ở ≤ 899px) với "Thêm bởi", số member được xem, chip
 * "Mới" và nút "Gỡ board" (board `app`). Mở trang lúc có mục mới thì lưu mốc đã xem (UI-4); chip giữ suốt lần xem.
 * (120b UI-1) Board `app` có thêm nút "Quy tắc đóng" trước nút gỡ. Hộp sửa quy tắc đặt ngoài vòng lặp hàng để sống qua lần làm mới
 * danh sách khi hàng của nó rời bảng (board vừa bị gỡ ở nơi khác); chỉ khi đóng hộp mới làm mới và focus về tiêu đề khối.
 * (119 UI-4, UI-5) Đoạn giải thích cờ hạn chế sau câu dẫn; lượt tự cấp dưới dòng nguồn của ô Board; ô Thao tác của mọi hàng là cột
 * `actionStack`: công tắc Hạn chế → lỗi lưu → Quy tắc đóng → Gỡ board / ghi chú cấu hình.
 */
export function ProjectListBlock() {
  const client = useQueryClient();
  const query = useProjectManage();
  const data = query.data;
  useMarkProjectsSeen(data);
  const [seenNew, setSeenNew] = useState<ReadonlySet<number>>(() => new Set());
  useEffect(() => setSeenNew((prev) => markNewSeqs(prev, data)), [data]);
  const [openSeq, setOpenSeq] = useState<number | null>(null);
  const [ruleTarget, setRuleTarget] = useState<{ readonly seq: number; readonly name: string } | null>(null);
  const [removed, setRemoved] = useState<{ readonly name: string; readonly result: ProjectRemoved } | null>(null);
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const state = projectListState(data, query.isError);
  const now = new Date();

  // Focus sau khi hộp đã rời DOM (hộp modal làm phần còn lại của trang inert khi còn mở).
  useEffect(() => {
    if (focus === null) return;
    const target =
      focus.to === "heading"
        ? null
        : sectionRef.current?.querySelector<HTMLElement>(`[data-testid="admin-project-row"][data-seq="${focus.seq}"] [data-testid="admin-project-${focus.to}"]`);
    (target ?? headingRef.current)?.focus();
    setFocus(null);
  }, [focus]);

  const refresh = (): void => void client.invalidateQueries({ queryKey: projectManageQueryKey, exact: true });

  return (
    <section ref={sectionRef} className={styles.block} data-testid="admin-projects-list" data-state={state} aria-labelledby={headingId}>
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{listCopy.heading}</h2>
      <p className={`${styles.muted} t-meta`}>{listCopy.intro}</p>
      {state !== "loading" && state !== "error" ? (
        <details className={styles.more}>
          <summary className={`${styles.moreSummary} t-meta`}>{listCopy.restrictedHelpSummary}</summary>
          <p className={`${styles.muted} t-meta`} data-testid="admin-projects-restricted-help">{`${listCopy.restrictedHelp} ${restrictedDefault}`}</p>
        </details>
      ) : null}
      {removed !== null ? (
        <p className={`${styles.muted} t-meta`} role="status" data-testid="admin-projects-removed">
          {listCopy.removed(removed.name, removed.result.purgedIssues, removed.result.keptIssues)}
        </p>
      ) : null}
      {state === "loading" ? (
        <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="admin-projects-loading">{listCopy.loading}</p>
      ) : null}
      {state === "error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="admin-projects-load-error"
          title={listCopy.loadErrorTitle}
          actions={<Button data-testid="admin-projects-retry" onClick={() => void query.refetch()}>{listCopy.retry}</Button>}
        >
          <p>{listCopy.loadErrorBody}</p>
        </Notice>
      ) : null}
      {state === "empty" ? <p className={`${styles.muted} t-meta`} data-testid="admin-projects-empty">{listCopy.empty}</p> : null}
      {state === "ok" && data !== undefined ? (
        <table className={styles.table} data-testid="admin-projects-table">
          <caption className="sr-only">{listCopy.caption}</caption>
          <colgroup>
            <col />
            <col className={styles.cAddedBy} />
            <col className={styles.cMembers} />
            <col className={styles.cActions} />
          </colgroup>
          <thead className={styles.head}>
            <tr>
              <th scope="col" className="t-label">{listCopy.colBoard}</th>
              <th scope="col" className="t-label">{listCopy.colAddedBy}</th>
              <th scope="col" className="t-label">{listCopy.colMembers}</th>
              <th scope="col" className="t-label">{listCopy.colActions}</th>
            </tr>
          </thead>
          <tbody>
            {data.projects.map((row) => (
              <ProjectRow
                key={row.seq}
                row={row}
                now={now}
                isNew={rowIsNew(row, seenNew)}
                dialogOpen={openSeq === row.seq}
                onOpen={() => {
                  setRemoved(null);
                  setOpenSeq(row.seq);
                }}
                onOpenCloseRule={() => setRuleTarget({ seq: row.seq, name: projectName(row) })}
                onClose={(refreshList) => {
                  setOpenSeq(null);
                  setFocus({ to: "remove", seq: row.seq });
                  if (refreshList) refresh();
                }}
                onRemoved={(result) => {
                  setOpenSeq(null);
                  setRemoved({ name: projectName(row), result });
                  setFocus({ to: "heading" });
                  refresh();
                }}
              />
            ))}
          </tbody>
        </table>
      ) : null}
      {ruleTarget !== null ? (
        <CloseRuleDialog
          key={ruleTarget.seq}
          seq={ruleTarget.seq}
          name={ruleTarget.name}
          role="admin"
          onClose={(refreshList) => {
            setRuleTarget(null);
            // Board đã không còn: hàng sẽ rời bảng, focus về tiêu đề khối.
            setFocus(refreshList ? { to: "heading" } : { to: "close-rule", seq: ruleTarget.seq });
            if (refreshList) refresh();
          }}
        />
      ) : null}
    </section>
  );
}

interface ProjectRowProps {
  readonly row: ProjectManageRowDto;
  readonly now: Date;
  readonly isNew: boolean;
  readonly dialogOpen: boolean;
  readonly onOpen: () => void;
  readonly onOpenCloseRule: () => void;
  readonly onClose: (refresh: boolean) => void;
  readonly onRemoved: (removed: ProjectRemoved) => void;
}

function ProjectRow({ row, now, isNew, dialogOpen, onOpen, onOpenCloseRule, onClose, onRemoved }: ProjectRowProps) {
  const name = projectName(row);
  const addedBy = addedByView(row, now);
  const actions = rowActions(row);
  const selfGrants = selfGrantsView(row, now);
  return (
    <tr className={styles.row} data-testid="admin-project-row" data-seq={String(row.seq)} data-source={row.source}>
      <td className={styles.board}>
        <span className={styles.line}>
          <span className="t-body-strong">{name}</span>
          {isNew ? <StatusBadge tone="accent" data-testid="admin-project-new">{listCopy.newChip}</StatusBadge> : null}
        </span>
        <span className={`${styles.meta} t-meta`}>{sourceLine(row)}</span>
        {selfGrants !== null ? <SelfGrants view={selfGrants} /> : null}
      </td>
      <td className={styles.cell} data-testid="admin-project-added-by">
        <span className={`${styles.label} t-label`} aria-hidden="true">{listCopy.colAddedBy}</span>
        {addedBy.kind === "none" ? (
          <span>
            <span className="t-ui" aria-hidden="true">—</span>
            <span className="sr-only">{listCopy.noAdder}</span>
          </span>
        ) : (
          <span className={styles.stack}>
            <span className="t-ui">{addedBy.name}</span>
            <time dateTime={addedBy.at} title={addedBy.full} className={`${styles.meta} t-meta`}>{addedBy.short}</time>
          </span>
        )}
      </td>
      <td className={styles.cell}>
        <span className={`${styles.label} t-label`} aria-hidden="true">{listCopy.colMembers}</span>
        <span className={`${styles.count} t-ui`} data-testid="admin-project-members" data-count={String(row.memberCount)}>{row.memberCount}</span>
      </td>
      <td className={styles.actions}>
        <div className={styles.actionStack}>
          <RestrictedSwitch seq={row.seq} saved={row.restricted} name={name} />
          {actions.closeRule ? (
            <Button data-testid="admin-project-close-rule" aria-label={closeRuleCopy.adminButtonLabel(name)} onClick={onOpenCloseRule}>{closeRuleCopy.button}</Button>
          ) : null}
          {actions.remove ? <Button data-testid="admin-project-remove" aria-label={listCopy.removeLabel(name)} onClick={onOpen}>{listCopy.remove}</Button> : null}
          {dialogOpen ? <ProjectRemoveDialog seq={row.seq} name={name} role="admin" onClose={onClose} onRemoved={onRemoved} /> : null}
          {actions.configNote ? <p className={`${styles.muted} t-meta`} data-testid="admin-project-config-note">{listCopy.configNote}</p> : null}
        </div>
      </td>
    </tr>
  );
}

/** (119 UI-4) Lượt tự cấp trong ô Board: 3 mới nhất, còn lại trong `details`. */
function SelfGrants({ view }: { readonly view: NonNullable<ReturnType<typeof selfGrantsView>> }) {
  const labelId = useId();
  return (
    <div className={styles.selfGrants} data-testid="admin-project-self-grants">
      <span id={labelId} className={`${styles.meta} t-label`}>{listCopy.selfGrantsLabel}</span>
      <SelfGrantList items={view.shown} labelledBy={labelId} />
      {view.more.length > 0 ? (
        <details className={styles.more} data-testid="admin-project-self-grants-more">
          <summary className={`${styles.moreSummary} t-meta`}>{view.moreLabel}</summary>
          <SelfGrantList items={view.more} labelledBy={labelId} />
        </details>
      ) : null}
    </div>
  );
}

function SelfGrantList({ items, labelledBy }: { readonly items: readonly SelfGrantItemView[]; readonly labelledBy: string }) {
  return (
    <ul className={styles.grantList} aria-labelledby={labelledBy}>
      {items.map((g) => (
        <li key={g.key} data-testid="admin-project-self-grant">
          <span className="t-ui">{g.name}</span>
          <span className={styles.meta} aria-hidden="true">{" · "}</span>
          <time dateTime={g.at} title={g.full} className={`${styles.meta} t-meta`}>{g.short}</time>
        </li>
      ))}
    </ul>
  );
}

/** (119 UI-5) Công tắc Hạn chế của hàng: lưu ngay khi bấm; dòng trạng thái có chữ; lỗi lưu ngay dưới. */
function RestrictedSwitch({ seq, saved, name }: { readonly seq: number; readonly saved: boolean; readonly name: string }) {
  const restricted = useProjectRestricted(seq, saved);
  const view = restrictedView(saved, restricted.pending);
  return (
    <>
      <label className={styles.restricted}>
        <Switch
          checked={view.checked}
          disabled={view.busy}
          aria-busy={view.busy ? "true" : undefined}
          aria-label={listCopy.restrictedName(name)}
          data-testid="admin-project-restricted"
          data-restricted={String(saved)}
          onChange={(e) => restricted.toggle(e.currentTarget.checked)}
        />
        <span className={styles.stack}>
          <span className="t-ui" aria-hidden="true">{listCopy.restrictedLabel}</span>
          <span className={`${styles.meta} t-meta`} role="status">{view.status}</span>
        </span>
      </label>
      {restricted.error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="admin-project-restricted-error" data-error-code={restricted.error.code}>
          {restricted.error.text}
        </p>
      ) : null}
    </>
  );
}
