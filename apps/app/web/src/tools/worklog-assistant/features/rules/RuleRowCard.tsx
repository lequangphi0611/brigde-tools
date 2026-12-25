import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconPlus, IconX } from "../../../../shared/ui/Icons.tsx";
import type { ProjectKind } from "./api.ts";
import { errorElementId, FieldErrors } from "./FieldErrors.tsx";
import { copy } from "./rules-copy.ts";
import {
  errorsFor,
  MAX_WORK_TYPES,
  rowFieldId,
  textareaRows,
  workTypeFieldId,
  type FieldError,
  type RowForm,
  type RowTextField,
  type WorkTypeField,
} from "./rules-logic.ts";
import styles from "./RuleRowCard.module.css";

/** `id` của một phần tử trong thẻ (ô, nhãn, gợi ý, h2): duy nhất theo trang và khoá client của dự án / loại việc. */
export const rowElementId = (idBase: string, rowKey: string, part: string): string => `${idBase}-${rowKey}-${part}`;

interface RuleRowCardProps {
  readonly row: RowForm;
  /** Vị trí trong form = chỉ số gửi lên (`data-index`). */
  readonly index: number;
  readonly idBase: string;
  /** Mọi lỗi của trang; thẻ lọc theo ô của mình. */
  readonly errors: readonly FieldError[];
  readonly onField: (field: RowTextField, value: string) => void;
  readonly onKind: (kind: ProjectKind) => void;
  readonly onWorkTypeField: (wtKey: string, field: WorkTypeField, value: string) => void;
  readonly onAddWorkType: () => void;
  readonly onRemoveWorkType: (wtKey: string) => void;
  readonly onRemove: () => void;
}

const describedBy = (ids: ReadonlyArray<string | null>): string | undefined => {
  const list = ids.filter((x): x is string => x !== null);
  return list.length === 0 ? undefined : list.join(" ");
};

/**
 * Thẻ một dự án (093 UI, mục 3): h2 "Dự án k · <tên>" (thẻ chỉ có đúng một heading cấp 2), hàng trường nhãn trái / ô phải. Lỗi của server gắn
 * dưới đúng ô theo khoá client (`aria-invalid` + `aria-describedby` = gợi ý + các câu lỗi). Không kiểm gì ở client.
 */
export function RuleRowCard({ row, index, idBase, errors, onField, onKind, onWorkTypeField, onAddWorkType, onRemoveWorkType, onRemove }: RuleRowCardProps) {
  const id = (part: string): string => rowElementId(idBase, row.key, part);
  const k = index + 1;
  const name = row.project.trim();
  const errorsOf = (field: RowTextField | "workTypes"): FieldError[] => errorsFor(errors, rowFieldId(row.key, field));
  const errIds = (list: readonly FieldError[]): string[] => list.map((e) => errorElementId(idBase, e));
  const invalid = (list: readonly FieldError[]): "true" | undefined => (list.length > 0 ? "true" : undefined);

  const projectErrors = errorsOf("project");
  const ticketErrors = errorsOf("defaultLogTicket");
  const workTypeListErrors = errorsOf("workTypes");
  const patternErrors = errorsOf("patterns");
  const full = row.workTypes.length >= MAX_WORK_TYPES;

  const signal = (field: "prefixes" | "repos" | "keywords", label: string, sans: boolean) => {
    const list = errorsOf(field);
    return (
      <div className={styles.signal}>
        <label htmlFor={id(field)} className="t-label">{label}</label>
        <textarea
          id={id(field)}
          className={`${styles.textarea} ${sans ? styles.sans : ""}`}
          data-testid={`worklog-rules-${field}`}
          value={row[field]}
          rows={textareaRows(row[field])}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={invalid(list)}
          aria-describedby={describedBy([id("signals-hint"), ...errIds(list)])}
          onChange={(e) => onField(field, e.target.value)}
        />
        <FieldErrors errors={list} idBase={idBase} />
      </div>
    );
  };

  return (
    <section className={styles.card} data-testid="worklog-rules-row" data-index={index} aria-labelledby={id("title")}>
      <div className={styles.head}>
        <h2 id={id("title")} className={`${styles.title} t-title-section`} tabIndex={-1}>{copy.rowTitle(k, name)}</h2>
        <Button variant="secondary" data-testid="worklog-rules-remove-row" aria-label={copy.removeRowLabel(k, name)} onClick={onRemove}>
          <IconX />
          {copy.removeRow}
        </Button>
      </div>

      <div className={styles.field}>
        <label htmlFor={id("project")} className={`${styles.label} t-label`}>{copy.label.project}</label>
        <div className={styles.control}>
          <input
            id={id("project")}
            className={`${styles.input} ${styles.sans} ${styles.project}`}
            data-testid="worklog-rules-project"
            value={row.project}
            autoComplete="off"
            aria-required="true"
            aria-invalid={invalid(projectErrors)}
            aria-describedby={describedBy(errIds(projectErrors))}
            onChange={(e) => onField("project", e.target.value)}
          />
          <FieldErrors errors={projectErrors} idBase={idBase} />
        </div>
      </div>

      <div className={styles.field}>
        <span id={id("kind-label")} className={`${styles.label} t-label`}>{copy.label.kind}</span>
        <div className={styles.options} role="radiogroup" aria-labelledby={id("kind-label")}>
          {(["A", "B"] as const).map((kind) => {
            const c = kind === "A" ? copy.kindA : copy.kindB;
            return (
              <label key={kind} className={styles.option}>
                <input
                  type="radio"
                  className={styles.radio}
                  name={id("kind")}
                  value={kind}
                  checked={row.kind === kind}
                  data-testid={kind === "A" ? "worklog-rules-kind-a" : "worklog-rules-kind-b"}
                  onChange={() => onKind(kind)}
                />
                <span className="t-body">
                  <strong>{c.strong}</strong>
                  {c.rest}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor={id("default-ticket")} className={`${styles.label} t-label`}>{copy.label.defaultTicket}</label>
        <div className={styles.control}>
          <input
            id={id("default-ticket")}
            className={`${styles.input} ${styles.ticket}`}
            data-testid="worklog-rules-default-ticket"
            value={row.defaultLogTicket}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid(ticketErrors)}
            aria-describedby={describedBy([id("default-ticket-hint"), ...errIds(ticketErrors)])}
            onChange={(e) => onField("defaultLogTicket", e.target.value)}
          />
          <FieldErrors errors={ticketErrors} idBase={idBase} />
          <p id={id("default-ticket-hint")} className={`${styles.muted} t-meta`}>{copy.hint.defaultTicket}</p>
        </div>
      </div>

      <div className={styles.field}>
        <span id={id("work-types-label")} className={`${styles.label} t-label`}>{copy.label.workTypes}</span>
        <div className={styles.control} role="group" aria-labelledby={id("work-types-label")} aria-describedby={id("work-types-hint")}>
          <p id={id("work-types-hint")} className={`${styles.muted} t-meta`}>{copy.hint.workTypes}</p>
          {row.workTypes.length === 0 ? (
            <p className={`${styles.muted} t-meta`}>{copy.noWorkTypes}</p>
          ) : (
            <div className={styles.workTypes}>
              <div className={`${styles.workTypeHead} t-label`} aria-hidden="true">
                <span>{copy.label.workTypeCol}</span>
                <span>{copy.label.ticketCol}</span>
              </div>
              {row.workTypes.map((w, j) => {
                const typeErrors = errorsFor(errors, workTypeFieldId(row.key, w.key, "workType"));
                const wtTicketErrors = errorsFor(errors, workTypeFieldId(row.key, w.key, "ticket"));
                return (
                  <div key={w.key} className={styles.workTypeRow} data-testid="worklog-rules-work-type-row" data-index={j}>
                    <div className={styles.cell}>
                      <input
                        id={id(`${w.key}-work-type`)}
                        className={`${styles.input} ${styles.sans}`}
                        data-testid="worklog-rules-work-type"
                        value={w.workType}
                        autoComplete="off"
                        aria-label={copy.workTypeLabel(j + 1)}
                        aria-invalid={invalid(typeErrors)}
                        aria-describedby={describedBy(errIds(typeErrors))}
                        onChange={(e) => onWorkTypeField(w.key, "workType", e.target.value)}
                      />
                      <FieldErrors errors={typeErrors} idBase={idBase} />
                    </div>
                    <div className={styles.cell}>
                      <input
                        className={styles.input}
                        data-testid="worklog-rules-work-type-ticket"
                        value={w.ticket}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={copy.workTypeTicketLabel(j + 1)}
                        aria-invalid={invalid(wtTicketErrors)}
                        aria-describedby={describedBy(errIds(wtTicketErrors))}
                        onChange={(e) => onWorkTypeField(w.key, "ticket", e.target.value)}
                      />
                      <FieldErrors errors={wtTicketErrors} idBase={idBase} />
                    </div>
                    <IconButton label={copy.removeWorkTypeLabel(j + 1)} data-testid="worklog-rules-remove-work-type" onClick={() => onRemoveWorkType(w.key)}>
                      <IconX />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          )}
          <FieldErrors errors={workTypeListErrors} idBase={idBase} />
          <div className={styles.addLine}>
            <Button variant="secondary" id={id("add-work-type")} data-testid="worklog-rules-add-work-type" disabled={full} onClick={onAddWorkType}>
              <IconPlus />
              {copy.addWorkType}
            </Button>
            {full ? <p className={`${styles.muted} t-meta`}>{copy.workTypesFull}</p> : null}
          </div>
        </div>
      </div>

      <div className={styles.field}>
        <span id={id("signals-label")} className={`${styles.label} t-label`}>{copy.label.signals}</span>
        <div className={styles.control} role="group" aria-labelledby={id("signals-label")}>
          <p id={id("signals-hint")} className={`${styles.muted} t-meta`}>{copy.hint.signals}</p>
          <div className={styles.signals}>
            {signal("prefixes", copy.label.prefixes, false)}
            {signal("repos", copy.label.repos, false)}
            {signal("keywords", copy.label.keywords, true)}
          </div>
        </div>
      </div>

      <div className={styles.field}>
        {/* 192: "Bắt buộc" đứng ngay sau tên ô; ngoài `label` để tên a11y của ô không đổi. */}
        <span className={styles.labelLine}>
          <label htmlFor={id("patterns")} className={`${styles.label} t-label`}>{copy.label.patterns}</label>
          <span id={id("patterns-required")} className={`${styles.required} t-meta`}>{copy.patternsRequired}</span>
        </span>
        <div className={styles.control}>
          <textarea
            id={id("patterns")}
            className={styles.textarea}
            data-testid="worklog-rules-patterns"
            value={row.patterns}
            rows={textareaRows(row.patterns)}
            spellCheck={false}
            autoCapitalize="off"
            aria-invalid={invalid(patternErrors)}
            aria-describedby={describedBy([id("patterns-required"), id("patterns-hint"), ...errIds(patternErrors)])}
            onChange={(e) => onField("patterns", e.target.value)}
          />
          <FieldErrors errors={patternErrors} idBase={idBase} />
          <p id={id("patterns-hint")} className={`${styles.muted} t-meta`}>
            {copy.hint.patterns}
          </p>
        </div>
      </div>
    </section>
  );
}
