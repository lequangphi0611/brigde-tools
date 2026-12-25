import { Link } from "@tanstack/react-router";
import { useEffect, useId, useReducer, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevronRight, IconPlus } from "../../../../shared/ui/Icons.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { copyFlavorOf } from "../../shared/jira-flavor.ts";
import { useJiraFlavor } from "../../shared/use-jira-flavor.ts";
import { LeaveGuard } from "../../shared/LeaveGuard.tsx";
import { reviewInstruction, type InstructionReviewOutcome, type RuleSetSummaryDto } from "./api.ts";
import { EditExamplesBlock } from "./EditExamplesBlock.tsx";
import { FieldErrors } from "./FieldErrors.tsx";
import { InstructionBlock } from "./InstructionBlock.tsx";
import { InstructionReviewDialog } from "./InstructionReviewDialog.tsx";
import { reviewPassed, type ReviewPhase } from "./review-logic.ts";
import { rowElementId, RuleRowCard } from "./RuleRowCard.tsx";
import { setBarModel, setOpErrorOf, suggestedSetName, type SetOpError } from "./rule-sets-logic.ts";
import { RuleSetBar, setBarIds } from "./RuleSetBar.tsx";
import { RuleSetDialog, type RuleSetDialogKind } from "./RuleSetDialog.tsx";
import { copy, shareCopy } from "./rules-copy.ts";
import {
  editorStateOf,
  emptyRow,
  emptyWorkType,
  errorsFor,
  headerText,
  INSTRUCTION_FIELD,
  isDirty,
  MAX_ROWS,
  payloadOf,
  ROWS_FIELD,
  rulesReducer,
  savedVisible,
  type EditorSource,
  type RulesForm,
} from "./rules-logic.ts";
import { RulesSaveBar } from "./RulesSaveBar.tsx";
import { ShareBlock } from "./ShareBlock.tsx";
import { TicketCheckBlock } from "./TicketCheckBlock.tsx";
import { placeRowsOfForm, placeRowsOfMappings, savedTicketWarning, ticketCheckView } from "./ticket-check-logic.ts";
import { useTicketCheck } from "./use-ticket-check.ts";
import { useReloadRuleSet, useRuleSetOps, useSaveWorklogRules } from "./use-worklog-rules.ts";
import styles from "./RulesEditor.module.css";

interface RulesEditorProps {
  /** Dữ liệu đầu (chi tiết bộ đang xem, hoặc chưa có bộ nào): form khởi tạo một lần từ đây. */
  readonly source: EditorSource;
  /** Tên bộ đang xem theo chi tiết đã tải (để vẫn hiện "<tên> (đã xoá)" khi bộ không còn trong danh sách). */
  readonly sourceName: string | null;
  /** Danh sách bộ còn sống hiện tại (tải lại nền chỉ đổi thanh chọn bộ, không bao giờ đổi form). */
  readonly sets: readonly RuleSetSummaryDto[];
  /** Gọi lúc dựng: có đưa focus về h1 không (sau tạo bộ, xoá bộ, Bỏ thay đổi, "Mở bộ đang dùng"). */
  readonly takeFocusHeading: () => boolean;
  /** "Mở bộ đang dùng": trang tải lại danh sách và dựng lại form. */
  readonly onOpenActive: () => void;
  /** Mở bộ khác (`?set=<id>`). */
  readonly onOpenSet: (id: number) => void;
  /** Xoá xong: mở `/worklog-assistant/rules` (bộ đang dùng, hoặc trang trống khi hết bộ). */
  readonly onDeleted: () => void;
}

type OpenDialog = { readonly kind: RuleSetDialogKind; readonly target: number | null; readonly opener: string };

/** Hộp xem lại instruction (098) đang mở: pha + số thứ tự lần gửi (kết quả của lần đã huỷ/cũ bị bỏ). */
type OpenReview = { readonly phase: ReviewPhase; readonly seq: number };

const MAIN_SELECTOR = '[data-testid="worklog-rules"]';

/**
 * Trang rule ở `ready` (093 UI + 094): thanh chọn bộ (khi có ≥ 1 bộ), đầu trang (phiên bản), giới thiệu, khối Instruction, danh sách thẻ dự án
 * hoặc trạng thái trống, thanh lưu, hộp thoại bộ (mỗi lúc một hộp). Mọi chuyển trạng thái form qua `rulesReducer` (thuần, có test); thanh
 * chọn bộ qua `setBarModel`. Đang lưu: cả form trong `fieldset disabled` và thanh chọn bộ vô hiệu. Focus theo mục "Luật trạng thái".
 */
export function RulesEditor({ source, sourceName, sets, takeFocusHeading, onOpenActive, onOpenSet, onDeleted }: RulesEditorProps) {
  const [state, dispatch] = useReducer(rulesReducer, source, editorStateOf);
  const save = useSaveWorklogRules();
  const reloadSet = useReloadRuleSet();
  const ops = useRuleSetOps();
  const ticketCheck = useTicketCheck(state.setId);
  const flavor = useJiraFlavor();
  const isAdmin = useIsAdmin();
  const [reloading, setReloading] = useState(false);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<SetOpError | null>(null);
  const [barError, setBarError] = useState<SetOpError | null>(null);
  const idBase = useId();
  const saveId = `${idBase}-save`;
  const addRowId = `${idBase}-add-row`;
  const barIds = setBarIds(idBase);
  const focusNext = useRef<(() => HTMLElement | null) | null>(null);
  const [review, setReview] = useState<OpenReview | null>(null);
  const reviewSeq = useRef(0);
  const reviewAbort = useRef<AbortController | null>(null);
  // Tên đã biết của bộ đang xem: cập nhật theo danh sách, giữ lại khi bộ biến mất khỏi danh sách (mục "(đã xoá)").
  const knownName = useRef<string | null>(sourceName);
  const viewedEntry = state.setId === null ? undefined : sets.find((x) => x.id === state.setId);
  if (viewedEntry !== undefined) knownName.current = viewedEntry.name;

  useEffect(() => {
    if (takeFocusHeading()) document.querySelector<HTMLElement>(`${MAIN_SELECTOR} h1`)?.focus();
    // Chỉ lúc dựng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rời trang khi đang chờ AI: huỷ request.
  useEffect(() => () => reviewAbort.current?.abort(), []);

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
  const { base, form, errors, conflict, gone } = state;
  const full = form.length >= MAX_ROWS;
  const barBusy = saving || reloading || ops.busy;
  const bar = state.setId === null ? null : setBarModel({ sets, viewedId: state.setId, viewedName: knownName.current, gone });
  const viewingName = bar?.viewedName ?? "";

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (saving || conflict !== null || gone) return;
    const sent: RulesForm = form;
    const sentInstruction = state.instruction;
    dispatch({ type: "save_start" });
    save.mutate(payloadOf(base.version, sent, { ruleSetId: state.setId, instruction: sentInstruction }), {
      onSuccess: (outcome) => {
        dispatch({ type: "save_result", outcome, sent, sentInstruction });
        if (outcome.kind === "saved") focusNext.current = byId(saveId);
        // 093b D-5: lưu có thay đổi → tự kiểm ticket của đúng (bộ, phiên bản) vừa trả; lưu không đổi thì không.
        if (outcome.kind === "saved" && outcome.changed) {
          ticketCheck.run({ ruleSetId: outcome.ruleSet.id, version: outcome.ruleSet.version, rows: placeRowsOfMappings(outcome.ruleSet.rows) });
        }
      },
      onError: () => dispatch({ type: "save_result", outcome: { kind: "app_error" }, sent, sentInstruction }),
    });
  };

  // ---- Cải thiện instruction bằng AI (098): chỉ đề xuất, không lưu gì ----

  const improveButton = () => document.querySelector<HTMLElement>(`${MAIN_SELECTOR} [data-testid="worklog-rules-instruction-improve"]`);

  /** Gửi nội dung form hiện tại (instruction nguyên văn ô + bảng như `PUT /rules`); dùng cho nút cải thiện và "Thử lại". */
  const startReview = (): void => {
    if (saving) return;
    reviewAbort.current?.abort();
    const controller = new AbortController();
    reviewAbort.current = controller;
    const seq = ++reviewSeq.current;
    const sent: RulesForm = form;
    const body = { instruction: state.instruction, rows: payloadOf(base.version, sent).rows };
    setReview({ phase: { phase: "loading" }, seq });
    void reviewInstruction(body, controller.signal).then((outcome: InstructionReviewOutcome) => {
      if (reviewSeq.current !== seq) return;
      reviewAbort.current = null;
      if (outcome.kind === "invalid") {
        setReview(null);
        focusNext.current = () => document.querySelector<HTMLElement>(`${MAIN_SELECTOR} [aria-invalid="true"]`);
        dispatch({ type: "review_invalid", issues: outcome.issues, sent });
        return;
      }
      if (reviewPassed(outcome)) dispatch({ type: "review_passed" });
      setReview({ phase: { phase: "done", outcome }, seq });
    });
  };

  /** "Huỷ" (lúc chờ), "Bỏ" / "Đóng", Escape: đóng hộp, huỷ request nếu còn, form không đổi, focus về nút cải thiện. */
  const closeReview = (): void => {
    reviewAbort.current?.abort();
    reviewAbort.current = null;
    reviewSeq.current += 1;
    setReview(null);
    focusNext.current = improveButton;
  };

  /** "Dùng bản này": đề xuất (chuẩn hoá) vào ô Instruction, form bẩn, chưa lưu; focus ô Instruction. */
  const applyProposal = (proposal: string): void => {
    setReview(null);
    focusNext.current = byId(`${idBase}-instruction`);
    dispatch({ type: "use_proposal", value: proposal });
  };

  // ---- Thanh chọn bộ + hộp thoại (094) ----

  const openDialog = (kind: RuleSetDialogKind, opener: string, target: number | null = null): void => {
    setNameError(null);
    setDialogError(null);
    setBarError(null);
    setDialog({ kind, target, opener });
  };

  const closeDialog = (focusId: string | null): void => {
    setDialog(null);
    setNameError(null);
    setDialogError(null);
    if (focusId !== null) focusNext.current = byId(focusId);
  };

  const pick = (id: number): void => {
    if (id === state.setId) return;
    if (dirty) openDialog("discard", barIds.select, id);
    else onOpenSet(id);
  };

  const activate = (): void => {
    const id = state.setId;
    if (id === null || ops.busy) return;
    setBarError(null);
    ops.activate.mutate(id, {
      onSuccess: (r) => {
        setBarError(setOpErrorOf("activate", r));
        if (r.kind === "ok") focusNext.current = byId(barIds.select);
      },
      onError: () => setBarError(setOpErrorOf("activate", { kind: "app_error" })),
    });
  };

  const confirmDialog = (name: string): void => {
    if (dialog === null || ops.busy) return;
    setNameError(null);
    setDialogError(null);
    const fail = (op: "new" | "rename" | "delete") => () => setDialogError(setOpErrorOf(op, { kind: "app_error" }));
    switch (dialog.kind) {
      case "discard":
        if (dialog.target !== null) onOpenSet(dialog.target);
        return;
      case "new":
        ops.create.mutate(name, {
          onSuccess: (r) => {
            if (r.kind === "ok") {
              setDialog(null);
              onOpenSet(r.value.id);
            } else if (r.kind === "name_error") setNameError(r.code);
            else setDialogError(setOpErrorOf("new", r));
          },
          onError: fail("new"),
        });
        return;
      case "rename": {
        const id = state.setId;
        if (id === null) return;
        ops.rename.mutate(
          { id, name },
          {
            onSuccess: (r) => {
              if (r.kind === "ok") closeDialog(barIds.rename);
              else if (r.kind === "name_error") setNameError(r.code);
              else setDialogError(setOpErrorOf("rename", r));
            },
            onError: fail("rename"),
          },
        );
        return;
      }
      case "delete": {
        const id = state.setId;
        if (id === null) return;
        ops.remove.mutate(id, {
          onSuccess: (r) => {
            const error = setOpErrorOf("delete", r);
            if (error === null) {
              setDialog(null);
              onDeleted();
            } else setDialogError(error);
          },
          onError: fail("delete"),
        });
        return;
      }
    }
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
    void reloadSet(state.setId).then((r) => {
      setReloading(false);
      if (r.kind === "error") {
        dispatch({ type: "reload_failed" });
      } else if (r.kind === "gone") {
        dispatch({ type: "reload_gone" });
      } else {
        focusNext.current = heading;
        dispatch({ type: "reloaded", ruleSet: r.source.ruleSet, instruction: r.source.instruction, setId: r.source.setId });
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

  /** Nút kiểm (093b): phiên bản đã lưu của bộ đang xem, bảng lấy từ form gốc của phiên bản đó. */
  const runTicketCheck = (): void => {
    if (state.setId === null || base.version === null || dirty || saving || ticketCheck.state.phase === "checking") return;
    ticketCheck.run({ ruleSetId: state.setId, version: base.version, rows: placeRowsOfForm(base.form) });
  };

  const dialogPending = ops.create.isPending || ops.rename.isPending || ops.remove.isPending;
  const pickedName = dialog?.target === null || dialog === null ? "" : (sets.find((x) => x.id === dialog.target)?.name ?? "");

  return (
    <PageLayout
      topbar={
        <>
          <TopbarTitle>{copy.title}</TopbarTitle>
          {/* 100: lối vào trang "Bộ rule được share" (không mục nav mới, 088); chỉ ở trạng thái ready, không đọc API. */}
          <TopbarActions>
            <Link to="/worklog-assistant/shared-rules" search={{}} className={`${styles.sharedLink} t-ui`} data-testid="worklog-rules-shared-link">
              {shareCopy.sharedLink}
              <IconChevronRight size={14} />
            </Link>
          </TopbarActions>
        </>
      }
      data-testid="worklog-rules"
      data-state="ready"
      data-version={base.version ?? undefined}
      data-dirty={String(dirty)}
      data-set-id={state.setId ?? undefined}
      data-active={bar === null ? undefined : String(bar.viewedActive)}
    >
      <div className={styles.body}>
        {bar !== null && sets.length > 0 && state.setId !== null ? (
          <RuleSetBar
            model={bar}
            viewedId={state.setId}
            busy={barBusy}
            activating={ops.activate.isPending}
            error={barError}
            idBase={idBase}
            onPick={pick}
            onActivate={activate}
            onNew={() => openDialog("new", barIds.newSet)}
            onRename={() => openDialog("rename", barIds.rename)}
            onDelete={() => openDialog("delete", barIds.delete)}
            onOpenActive={onOpenActive}
          />
        ) : null}
        <p className={`${styles.version} t-meta`} data-testid="worklog-rules-version">{headerText(base)}</p>
        <div className={styles.intro}>
          <p className="t-body">{copy.intro.lead}</p>
          <details>
            <summary className={`${styles.summary} t-ui`}>{copy.intro.summary}</summary>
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
          </details>
        </div>
        <form className={styles.form} noValidate onSubmit={submit}>
          <fieldset className={styles.fieldset} disabled={saving}>
            <InstructionBlock
              value={state.instruction}
              errors={errorsFor(errors, INSTRUCTION_FIELD)}
              idBase={idBase}
              onChange={(value) => dispatch({ type: "set_instruction", value })}
              onImprove={startReview}
            />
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
              gone={gone}
              saved={savedVisible(state) && !saving ? state.saved : null}
              ticketWarnings={savedTicketWarning(ticketCheck.state, state.setId, state.saved?.version ?? null)}
              onShowTickets={() => {
                const heading = document.getElementById(`${idBase}-ticket-check-title`);
                heading?.scrollIntoView({ block: "start" });
                heading?.focus({ preventScroll: true });
              }}
              errorCount={errors.length}
              reviewBlocked={state.reviewBlocked}
              saveError={state.saveError}
              saveId={saveId}
              onDiscard={discard}
              onReload={reloadLatest}
              onFirstError={firstError}
              onOpenActive={onOpenActive}
            />
          </fieldset>
        </form>
        {/* 100: khối Share của bộ đang xem; ngoài form (không ảnh hưởng dirty, đang lưu không khoá "Tắt share"). */}
        {state.setId !== null && !gone ? <ShareBlock key={state.setId} setId={state.setId} dirty={dirty} hasVersion={base.version !== null} saving={saving} idBase={idBase} /> : null}
        {/* 093b: kiểm ticket trên Jira của bộ đang xem; ngoài form (không ảnh hưởng dirty), không có ở bộ được share / xem trước share. */}
        {state.setId !== null && !gone ? (
          <TicketCheckBlock
            view={ticketCheckView(ticketCheck.state, { setId: state.setId, baseVersion: base.version, dirty, saving, flavor: copyFlavorOf(flavor.data), isAdmin })}
            idBase={idBase}
            onRun={runTicketCheck}
          />
        ) : null}
        {/* 099: ví dụ học từ lần sửa của bộ đang xem; ngoài form (đang lưu không khoá Xoá, không ảnh hưởng dirty). */}
        {state.setId !== null ? <EditExamplesBlock key={state.setId} ruleSetId={state.setId} /> : null}
        {review !== null ? (
          <InstructionReviewDialog
            phase={review.phase}
            seq={review.seq}
            dirty={dirty}
            idBase={idBase}
            onCancel={closeReview}
            onClose={closeReview}
            onRetry={startReview}
            onUse={applyProposal}
          />
        ) : null}
        {dialog !== null && bar !== null ? (
          <RuleSetDialog
            kind={dialog.kind}
            viewingName={viewingName}
            pickedName={pickedName}
            initialName={dialog.kind === "new" ? suggestedSetName(sets) : viewingName}
            dirty={dirty}
            onlySet={bar.onlySet}
            pending={dialogPending}
            nameError={nameError}
            error={dialogError}
            idBase={idBase}
            onNameInput={() => {
              setNameError(null);
              setDialogError(null);
            }}
            onConfirm={confirmDialog}
            onCancel={() => closeDialog(dialog.opener)}
            onOpenActive={onOpenActive}
          />
        ) : null}
      </div>
      <LeaveGuard dirty={dirty} />
    </PageLayout>
  );
}
