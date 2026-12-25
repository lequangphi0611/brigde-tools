import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout } from "../../../../shared/ui/PageLayout.tsx";
import { WorklogTrail } from "../../shared/WorklogTrail.tsx";
import type { RuleSetSummaryDto } from "./api.ts";
import { OpenActiveLink } from "./OpenActiveLink.tsx";
import { activeSetIdOf, rulesPageStateOf, setParamOf, type RulesPageState } from "./rule-sets-logic.ts";
import { copy, setCopy } from "./rules-copy.ts";
import { NO_SET_SOURCE, sourceOfDetail, type EditorSource } from "./rules-logic.ts";
import { RulesEditor } from "./RulesEditor.tsx";
import { refreshRuleSets, RuleSetNotFound, useRuleSet, useRuleSets } from "./use-worklog-rules.ts";
import styles from "./RulesEditor.module.css";

const route = getRouteApi("/worklog-assistant/rules");

/** Hành động cấp trang mà editor gọi (điều hướng, dựng lại form). */
interface PageActions {
  /** Editor gọi lúc dựng: có cần đưa focus về h1 không (một lần). */
  readonly takeFocusHeading: () => boolean;
  readonly openActive: () => void;
  readonly openSet: (id: number) => void;
  readonly deleted: () => void;
}

/**
 * `/worklog-assistant/rules` (093, 094): bộ rule log work của chính người dùng. `?set` (094 D-7) chọn bộ đang xem: vắng → bộ đang dùng (ghim
 * theo danh sách tải mới lúc mở; chưa có bộ nào → trang trống của 093); số nguyên dương → bộ đó; khác → "không tìm thấy bộ". Form dựng lại
 * (`key`) khi đổi bộ, sau xoá bộ và khi bấm "Mở bộ đang dùng"; tải lại nền không bao giờ đổi form. Không gọi Jira.
 */
export function WorklogRulesPage() {
  const param = setParamOf(route.useSearch().set);
  const navigate = useNavigate();
  const client = useQueryClient();
  const [generation, setGeneration] = useState(0);
  const focusHeading = useRef(false);

  const restart = (): void => {
    focusHeading.current = true;
    setGeneration((g) => g + 1);
  };
  const actions: PageActions = {
    takeFocusHeading: () => {
      const v = focusHeading.current;
      focusHeading.current = false;
      return v;
    },
    // Link tự điều hướng; ở đúng URL đó thì đây là cách tải lại danh sách và dựng lại form.
    openActive: () => {
      void refreshRuleSets(client);
      restart();
    },
    openSet: (id) => {
      focusHeading.current = true;
      void navigate({ to: "/worklog-assistant/rules", search: { set: id } });
    },
    deleted: () => {
      restart();
      void navigate({ to: "/worklog-assistant/rules", search: {} });
    },
  };

  if (param.kind === "invalid") return <StatusView state="not_found" onRetry={() => undefined} onOpenActive={actions.openActive} />;
  if (param.kind === "id") return <SetView key={`set-${param.id}-${generation}`} id={param.id} actions={actions} />;
  return <ActiveView key={`active-${generation}`} actions={actions} />;
}

interface ViewProps {
  readonly actions: PageActions;
}

/** Xem bộ theo `?set=<id>`. */
function SetView({ id, actions }: ViewProps & { readonly id: number }) {
  const sets = useRuleSets();
  const detail = useRuleSet(id);
  const state = rulesPageStateOf({
    listReady: sets.data !== undefined,
    listFailed: sets.isError,
    detailReady: detail.data !== undefined,
    detailFailed: detail.isError,
    detailNotFound: detail.error instanceof RuleSetNotFound,
  });
  if (state !== "ready" || sets.data === undefined || detail.data === undefined) {
    return (
      <StatusView
        state={state === "ready" ? "loading" : state}
        onRetry={() => {
          void sets.refetch();
          void detail.refetch();
        }}
        onOpenActive={actions.openActive}
      />
    );
  }
  return <Editor source={sourceOfDetail(detail.data)} sourceName={detail.data.name} sets={sets.data} actions={actions} />;
}

/**
 * Không `?set`: ghim bộ đang dùng theo danh sách tải **sau khi** view dựng (không theo cache cũ, vd ngay sau khi xoá bộ duy nhất), rồi tải
 * chi tiết bộ đó. Bộ đang dùng đổi ở nơi khác sau đó không đổi bộ đang xem.
 */
function ActiveView({ actions }: ViewProps) {
  const sets = useRuleSets();
  const [pinned, setPinned] = useState<number | null | undefined>(undefined);
  if (pinned === undefined && sets.isFetchedAfterMount && sets.isSuccess) setPinned(activeSetIdOf(sets.data));
  const detail = useRuleSet(pinned ?? null);

  let state: RulesPageState;
  if (pinned === undefined) state = sets.isFetchedAfterMount && sets.isError ? "load_error" : "loading";
  else if (pinned === null) state = "ready";
  else {
    state = rulesPageStateOf({
      listReady: sets.data !== undefined,
      listFailed: sets.isError,
      detailReady: detail.data !== undefined,
      detailFailed: detail.isError,
      detailNotFound: detail.error instanceof RuleSetNotFound,
    });
  }
  const retry = (): void => {
    void sets.refetch();
    if (pinned !== undefined && pinned !== null) void detail.refetch();
  };

  if (state === "ready" && pinned === null) return <Editor source={NO_SET_SOURCE} sourceName={null} sets={sets.data ?? []} actions={actions} />;
  if (state === "ready" && sets.data !== undefined && detail.data !== undefined) {
    return <Editor source={sourceOfDetail(detail.data)} sourceName={detail.data.name} sets={sets.data} actions={actions} />;
  }
  return <StatusView state={state === "ready" ? "loading" : state} onRetry={retry} onOpenActive={actions.openActive} />;
}

function Editor(p: ViewProps & { readonly source: EditorSource; readonly sourceName: string | null; readonly sets: readonly RuleSetSummaryDto[] }) {
  return (
    <RulesEditor
      source={p.source}
      sourceName={p.sourceName}
      sets={p.sets}
      takeFocusHeading={p.actions.takeFocusHeading}
      onOpenActive={p.actions.openActive}
      onOpenSet={p.actions.openSet}
      onDeleted={p.actions.deleted}
    />
  );
}

interface StatusViewProps {
  readonly state: Exclude<RulesPageState, "ready">;
  readonly onRetry: () => void;
  readonly onOpenActive: () => void;
}

/** Trang khi chưa có form: `loading`, `load_error` (Notice + Thử lại, copy 093), `not_found` (094: Notice + "Mở bộ đang dùng"). */
function StatusView({ state, onRetry, onOpenActive }: StatusViewProps) {
  return (
    <PageLayout topbar={<WorklogTrail parent={copy.parent} to="/worklog-assistant" title={copy.title} />} data-testid="worklog-rules" data-state={state} data-dirty="false">
      <div className={styles.body}>
        {state === "loading" ? (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-rules-loading">
            {copy.loading}
          </p>
        ) : state === "not_found" ? (
          <Notice flush testId="worklog-rules-not-found" title={setCopy.notFound.title} actions={<OpenActiveLink variant="secondary" onClick={onOpenActive} />}>
            <p>{setCopy.notFound.body}</p>
          </Notice>
        ) : (
          <Notice
            variant="error"
            role="alert"
            flush
            testId="worklog-rules-load-error"
            title={copy.loadErrorTitle}
            actions={
              <Button variant="secondary" data-testid="worklog-rules-retry" onClick={onRetry}>
                {copy.retry}
              </Button>
            }
          >
            <p>{copy.loadErrorBody}</p>
          </Notice>
        )}
      </div>
    </PageLayout>
  );
}
