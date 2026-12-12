import { useEffect, useId, useReducer, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconPlus } from "../../../../shared/ui/Icons.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import type { RuleSetDto } from "./api.ts";
import { FieldErrors } from "./FieldErrors.tsx";
import { rowElementId, RuleRowCard } from "./RuleRowCard.tsx";
import { copy } from "./rules-copy.ts";
import {
  emptyRow,
  emptyWorkType,
  errorsFor,
  headerText,
  initialEditorState,
  isDirty,
  MAX_ROWS,
  payloadOf,
  ROWS_FIELD,
  rulesReducer,
  savedVisible,
  type RulesForm,
} from "./rules-logic.ts";
import { RulesSaveBar } from "./RulesSaveBar.tsx";
import { useSaveWorklogRules } from "./use-worklog-rules.ts";
import styles from "./RulesEditor.module.css";

interface RulesEditorProps {
  /** Dữ liệu đầu của query: form khởi tạo một lần từ đây. */
  readonly initial: RuleSetDto | null;
  /** Dữ liệu query hiện tại (tải lại nền): chỉ chuyển cho reducer, không bao giờ đổi form. */
  readonly latest: RuleSetDto | null;
  /** Tải lại query ("Tải bản mới nhất"): `null` khi không tải được. */
  readonly reload: () => Promise<{ readonly ruleSet: RuleSetDto | null } | null>;
}

const MAIN_SELECTOR = '[data-testid="worklog-rules"]';

/**
 * Trang rule ở `ready` (093 UI): đầu trang (phiên bản), giới thiệu, danh sách thẻ dự án hoặc trạng thái trống, thanh lưu. Mọi chuyển trạng thái
 * qua `rulesReducer` (thuần, có test). Đang lưu: cả form trong `fieldset disabled`. Focus theo mục "Luật trạng thái".
 */
export function RulesEditor({ initial, latest, reload }: RulesEditorProps) {
  const [state, dispatch] = useReducer(rulesReducer, initial, initialEditorState);
  const save = useSaveWorklogRules();
  const [reloading, setReloading] = useState(false);
  const idBase = useId();
  const saveId = `${idBase}-save`;
  const addRowId = `${idBase}-add-row`;
  const focusNext = useRef<(() => HTMLElement | null) | null>(null);

  useEffect(() => {
    dispatch({ type: "background", ruleSet: latest });
  }, [latest]);

  useEffect(() => {
    const find = focusNext.current;
    if (find === null) return;
    const el = find();
    // Nút còn vô hiệu (fieldset đang lưu chưa mở lại): đợi lần render sau.
    if (el?.matches(":disabled") === true) return;
    focusNext.current = null;
    el?.focus();
  });

  const byId = (id: string) => () => document.getElementById(id);
  const heading = () => document.querySelector<HTMLElement>(`${MAIN_SELECTOR} h1`);

  const saving = save.isPending;
  const dirty = isDirty(state);
  const { base, form, errors, conflict } = state;
  const full = form.length >= MAX_ROWS;

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (saving || conflict !== null) return;
    const sent: RulesForm = form;
    dispatch({ type: "save_start" });
    save.mutate(payloadOf(base.version, sent), {
      onSuccess: (outcome) => {
        dispatch({ type: "save_result", outcome, sent });
        if (outcome.kind === "saved") focusNext.current = byId(saveId);
      },
      onError: () => dispatch({ type: "save_result", outcome: { kind: "app_error" }, sent }),
    });
  };

  const addRow = (): void => {
    if (full) return;
    const row = emptyRow();
    focusNext.current = byId(rowElementId(idBase, row.key, "project"));
    dispatch({ type: "add_row", row });
  };

  const removeRow = (index: number, rowKey: string): void => {
    const rest = form.filter((r) => r.key !== rowKey);
    const next = rest[Math.min(index, rest.length - 1)];
    focusNext.current = next === undefined ? byId(addRowId) : byId(rowElementId(idBase, next.key, "title"));
    dispatch({ type: "remove_row", rowKey });
  };

  const discard = (): void => {
    focusNext.current = heading;
    dispatch({ type: "discard" });
  };

  const reloadLatest = (): void => {
    if (reloading) return;
    setReloading(true);
    void reload().then((r) => {
      setReloading(false);
      if (r === null) {
        dispatch({ type: "reload_failed" });
      } else {
        focusNext.current = heading;
        dispatch({ type: "reloaded", ruleSet: r.ruleSet });
      }
    });
  };

  const firstError = (): void => {
    document.querySelector<HTMLElement>(`${MAIN_SELECTOR} [aria-invalid="true"]`)?.focus();
  };

  const addButton = (
    <Button variant="secondary" id={addRowId} data-testid="worklog-rules-add-row" disabled={full} onClick={addRow}>
      <IconPlus />
      {copy.addRow}
    </Button>
  );

  return (
    <PageLayout
      topbar={<TopbarTitle>{copy.title}</TopbarTitle>}
      data-testid="worklog-rules"
      data-state="ready"
      data-version={base.version ?? undefined}
      data-dirty={String(dirty)}
    >
      <div className={styles.body}>
        <p className={`${styles.version} t-meta`} data-testid="worklog-rules-version">{headerText(base)}</p>
        <div className={styles.intro}>
          <p className="t-body">{copy.intro.lead}</p>
          <dl className={`${styles.terms} t-meta`}>
            <dt>{copy.intro.kindA}</dt>
            <dd>{copy.intro.kindABody}</dd>
            <dt>{copy.intro.kindB}</dt>
            <dd>{copy.intro.kindBBody}</dd>
            <dt>{copy.intro.patterns}</dt>
            <dd>
              {copy.intro.patternsBefore}
              {copy.intro.patternsExamples.map((ex, i) => (
                <span key={ex}>
                  {i > 0 ? ", " : null}
                  <code className={styles.mono}>{ex}</code>
                </span>
              ))}
              {copy.intro.patternsAfter}
            </dd>
          </dl>
        </div>
        <form className={styles.form} noValidate onSubmit={submit}>
          <fieldset className={styles.fieldset} disabled={saving}>
            {form.length === 0 ? (
              <div className={styles.empty}>
                <p className="t-body" data-testid="worklog-rules-empty">{copy.empty}</p>
                <div>{addButton}</div>
              </div>
            ) : (
              <>
                <div className={styles.rows}>
                  {form.map((row, index) => (
                    <RuleRowCard
                      key={row.key}
                      row={row}
                      index={index}
                      idBase={idBase}
                      errors={errors}
                      onField={(field, value) => dispatch({ type: "set_row_field", rowKey: row.key, field, value })}
                      onKind={(kind) => dispatch({ type: "set_kind", rowKey: row.key, kind })}
                      onWorkTypeField={(wtKey, field, value) => dispatch({ type: "set_work_type_field", rowKey: row.key, wtKey, field, value })}
                      onAddWorkType={() => {
                        const workType = emptyWorkType();
                        focusNext.current = byId(rowElementId(idBase, row.key, `${workType.key}-work-type`));
                        dispatch({ type: "add_work_type", rowKey: row.key, workType });
                      }}
                      onRemoveWorkType={(wtKey) => {
                        const j = row.workTypes.findIndex((w) => w.key === wtKey);
                        const next = row.workTypes[j + 1];
                        focusNext.current = byId(rowElementId(idBase, row.key, next === undefined ? "add-work-type" : `${next.key}-work-type`));
                        dispatch({ type: "remove_work_type", rowKey: row.key, wtKey });
                      }}
                      onRemove={() => removeRow(index, row.key)}
                    />
                  ))}
                </div>
                <div className={styles.addLine}>
                  {addButton}
                  {full ? <p className={`${styles.muted} t-meta`} data-testid="worklog-rules-rows-full">{copy.rowsFull}</p> : null}
                </div>
              </>
            )}
            <FieldErrors errors={errorsFor(errors, ROWS_FIELD)} idBase={idBase} />
            <RulesSaveBar
              dirty={dirty}
              saving={saving}
              reloading={reloading}
              conflict={conflict}
              saved={savedVisible(state) && !saving ? state.saved : null}
              errorCount={errors.length}
              saveError={state.saveError}
              saveId={saveId}
              onDiscard={discard}
              onReload={reloadLatest}
              onFirstError={firstError}
            />
          </fieldset>
        </form>
      </div>
    </PageLayout>
  );
}
