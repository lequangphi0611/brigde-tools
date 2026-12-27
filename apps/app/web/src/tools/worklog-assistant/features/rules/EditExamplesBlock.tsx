import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { EDIT_EXAMPLE_FIELDS, type EditExampleDto, type ExampleFieldsDto } from "./api.ts";
import { changedLineOf, exampleCellText, examplesBlockStateOf, focusAfterDelete, worklogDayText } from "./edit-examples-logic.ts";
import { examplesCopy as copy } from "./rules-copy.ts";
import { useDeleteEditExample, useEditExamples, useForgetEditExample } from "./use-edit-examples.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./EditExamplesBlock.module.css";

interface EditExamplesBlockProps {
  /** Bộ đang xem (`state.setId` của form): khối chỉ dựng khi có bộ. */
  readonly ruleSetId: number;
}

/** Câu trong vùng `role="status"` sau khi xoá. */
type DeletedNote = { readonly text: string; readonly seq: number };

const deleteButtonId = (idBase: string, id: number): string => `${idBase}-del-${id}`;

/**
 * Khối "Ví dụ học từ lần sửa" (099 mục UI) dưới form bộ rule: ví dụ sửa của bộ đang xem, mới → cũ, mỗi ví dụ một thẻ (câu chat, so sánh
 * AI soạn / Đã log, ô đã đổi), nút Xoá từng ví dụ không hộp xác nhận. Không đọc hay đổi state form. `404` (bộ vừa bị xoá) → không vẽ gì.
 */
export function EditExamplesBlock({ ruleSetId }: EditExamplesBlockProps) {
  const query = useEditExamples(ruleSetId);
  const forget = useForgetEditExample(ruleSetId);
  const state = examplesBlockStateOf({ data: query.data, isError: query.isError, error: query.error });
  const idBase = useId();
  const headingId = `${idBase}-title`;
  const introId = `${idBase}-intro`;
  const [note, setNote] = useState<DeletedNote | null>(null);
  const focusNext = useRef<string | null>(null);
  // Id các thẻ đang vẽ (lần render gần nhất): đích focus sau khi xoá tính trên danh sách hiện tại, không phải lúc bấm.
  const shownIds = useRef<readonly number[]>([]);
  // Id các thẻ đang chờ server xoá: nút Xoá của chúng bị vô hiệu nên không làm đích focus.
  const pendingIds = useRef(new Set<number>());

  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    const el = document.getElementById(target);
    if (el === null) return;
    focusNext.current = null;
    el.focus();
  });

  shownIds.current = state.kind === "ready" ? state.examples.map((e) => e.id) : [];
  if (state.kind === "hidden") return null;

  const onPendingChange = (id: number, pending: boolean): void => {
    if (pending) pendingIds.current.add(id);
    else pendingIds.current.delete(id);
  };

  const onDeleted = (example: EditExampleDto, gone: boolean): void => {
    const next = focusAfterDelete(shownIds.current, example.id, pendingIds.current);
    focusNext.current = next.kind === "heading" ? headingId : deleteButtonId(idBase, next.id);
    setNote((n) => ({ text: gone ? copy.gone : copy.deleted(example.createdTime), seq: (n?.seq ?? 0) + 1 }));
    forget(example.id);
  };

  return (
    <section
      className={styles.block}
      aria-labelledby={headingId}
      aria-describedby={introId}
      aria-busy={state.kind === "loading" ? true : undefined}
      data-testid="worklog-examples"
      data-state={state.kind}
      data-count={state.kind === "ready" ? state.examples.length : undefined}
    >
      <div className={styles.head}>
        <h2 id={headingId} className="t-title-section" tabIndex={-1}>
          {copy.title}
        </h2>
        {state.kind === "ready" ? (
          <p className={`${styles.muted} ${styles.num} t-meta`} data-testid="worklog-examples-count" data-count={state.examples.length}>
            {copy.count(state.examples.length)}
          </p>
        ) : null}
      </div>
      <div id={introId} className={`${styles.intro} t-meta`}>
        <p>{copy.intro1}</p>
        <p>{copy.intro2}</p>
      </div>
      <div role="status" data-testid="worklog-examples-status">
        {note !== null ? (
          <p key={note.seq} className={`${styles.deleted} t-meta`} data-testid="worklog-examples-deleted">
            <IconCheck />
            <span>{note.text}</span>
          </p>
        ) : null}
      </div>
      {state.kind === "loading" ? (
        <p className={`${styles.muted} t-meta`} data-testid="worklog-examples-loading">
          {copy.loading}
        </p>
      ) : null}
      {state.kind === "empty" ? (
        <div className={styles.empty}>
          <p className="t-body" data-testid="worklog-examples-empty">
            {copy.empty}
          </p>
        </div>
      ) : null}
      {state.kind === "error" ? (
        <Notice
          variant="error"
          role="alert"
          testId="worklog-examples-error"
          title={copy.errorTitle}
          flush
          actions={
            <Button variant="secondary" data-testid="worklog-examples-retry" onClick={() => void query.refetch()}>
              {copy.retry}
            </Button>
          }
        >
          <p className="t-body">{copy.errorBody}</p>
        </Notice>
      ) : null}
      {state.kind === "ready" ? (
        <>
          {state.full ? (
            <p className={`${styles.muted} t-meta`} data-testid="worklog-examples-full">
              {copy.full(state.max)}
            </p>
          ) : null}
          <ul className={styles.list} aria-label={copy.listLabel}>
            {state.examples.map((e) => (
              <ExampleCard key={e.id} example={e} idBase={idBase} onPendingChange={onPendingChange} onDeleted={onDeleted} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

interface ExampleCardProps {
  readonly example: EditExampleDto;
  readonly idBase: string;
  readonly onPendingChange: (id: number, pending: boolean) => void;
  readonly onDeleted: (example: EditExampleDto, gone: boolean) => void;
}

/** Một thẻ ví dụ; mỗi thẻ một mutation xoá (các thẻ khác vẫn bấm được). Lỗi xoá hiện tại thẻ, mất khi bấm lại. */
function ExampleCard({ example, idBase, onPendingChange, onDeleted }: ExampleCardProps) {
  const remove = useDeleteEditExample();
  const [failed, setFailed] = useState(false);
  const cardId = `${idBase}-ex-${example.id}`;
  const errorId = `${cardId}-err`;
  const messageLabelId = `${cardId}-msg`;
  const pending = remove.isPending;
  const changedLine = changedLineOf(example.changed);

  const onDelete = (): void => {
    if (pending) return;
    setFailed(false);
    onPendingChange(example.id, true);
    // `mutateAsync`: kết quả về kể cả khi thẻ đã rời DOM (callback của `mutate` thì không).
    void remove.mutateAsync(example.id).then(
      (outcome) => {
        onPendingChange(example.id, false);
        if (outcome === "error") setFailed(true);
        else onDeleted(example, outcome === "gone");
      },
      () => {
        onPendingChange(example.id, false);
        setFailed(true);
      },
    );
  };

  return (
    <li
      className={styles.card}
      aria-labelledby={`${cardId}-time`}
      data-testid="worklog-example"
      data-example-id={example.id}
      data-usable={String(example.usable)}
    >
      <div className={styles.cardHead}>
        <h3 id={`${cardId}-time`} className={`${styles.time} ${styles.num} t-body-strong`} data-testid="worklog-example-time">
          {copy.loggedAt(example.createdTime)}
        </h3>
        <span className={`${styles.muted} t-meta`} data-testid="worklog-example-date">
          {copy.worklogDay(worklogDayText(example.date))}
        </span>
        {!example.usable ? (
          <StatusBadge tone="neutral" data-testid="worklog-example-unusable">
            {copy.unusable}
          </StatusBadge>
        ) : null}
        <span className={styles.deleteSlot}>
          <Button
            variant="secondary"
            id={deleteButtonId(idBase, example.id)}
            data-testid="worklog-example-delete"
            data-pending={pending ? "true" : undefined}
            aria-label={copy.deleteLabel(example.createdTime)}
            aria-describedby={failed ? errorId : undefined}
            disabled={pending}
            onClick={onDelete}
          >
            {pending ? copy.deleting : copy.delete}
          </Button>
        </span>
      </div>
      {failed ? (
        <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="worklog-example-delete-error">
          <IconWarn size={14} />
          <span>{copy.deleteError}</span>
        </p>
      ) : null}
      <div className={styles.message}>
        <p id={messageLabelId} className="t-label">
          {copy.youWrote}
        </p>
        <p className={`${styles.messageText} t-body`} aria-labelledby={messageLabelId} data-testid="worklog-example-message">
          {example.message}
        </p>
      </div>
      <div className={styles.scroll}>
        <table className={`${styles.table} t-body`}>
          <caption className="sr-only">{copy.caption(example.createdTime)}</caption>
          <colgroup>
            <col className={styles.colRow} />
            <col className={styles.colTicket} />
            <col className={styles.colRef} />
            <col className={styles.colHours} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <td />
              {EDIT_EXAMPLE_FIELDS.map((f) => (
                <th key={f} scope="col" className={`${styles.th} t-ui`}>
                  {copy.column[f]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <ExampleRow label={copy.rowAi} testId="worklog-example-ai" fields={example.aiDraft} changed={example.changed} logged={false} />
            <ExampleRow label={copy.rowLogged} testId="worklog-example-logged" fields={example.logged} changed={example.changed} logged />
          </tbody>
        </table>
      </div>
      {changedLine !== null ? (
        <p className={`${styles.muted} t-meta`} data-testid="worklog-example-changed">
          {changedLine}
        </p>
      ) : null}
    </li>
  );
}

interface ExampleRowProps {
  readonly label: string;
  readonly testId: string;
  readonly fields: ExampleFieldsDto;
  readonly changed: readonly string[];
  /** Hàng "Đã log": ô đã đổi chữ đậm. */
  readonly logged: boolean;
}

function ExampleRow({ label, testId, fields, changed, logged }: ExampleRowProps) {
  return (
    <tr data-testid={testId}>
      <th scope="row" className={`${styles.rowHead} t-ui`}>
        {label}
      </th>
      {EDIT_EXAMPLE_FIELDS.map((f) => {
        const text = exampleCellText(f, fields);
        const isChanged = changed.includes(f);
        const mono = f === "logTicket" || f === "workRef";
        return (
          <td
            key={f}
            className={`${styles.cell} ${mono ? styles.mono : ""} ${f === "durationMinutes" ? styles.num : ""}`}
            data-field={f}
            data-changed={String(isChanged)}
            data-strong={isChanged && logged ? "true" : undefined}
          >
            {text === null ? (
              <>
                <span className={styles.muted} aria-hidden="true">
                  {copy.blank}
                </span>
                <span className="sr-only">{copy.blankSr}</span>
              </>
            ) : (
              text
            )}
            {isChanged ? <span className="sr-only">{copy.changedSr}</span> : null}
          </td>
        );
      })}
    </tr>
  );
}
