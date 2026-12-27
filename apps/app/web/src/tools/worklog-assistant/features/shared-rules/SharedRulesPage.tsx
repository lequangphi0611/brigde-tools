import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevronLeft } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions } from "../../../../shared/ui/PageLayout.tsx";
import type { SharedRuleSetDto, SharedRuleSetSummaryDto } from "../../shared/shared-rule-set-dto.ts";
import { SharedRuleSetView } from "../../shared/SharedRuleSetView.tsx";
import { WorklogTrail } from "../../shared/WorklogTrail.tsx";
import { rulesTitle, setParamOf, useRuleSets, vnTimeLabel } from "../rules/index.ts";
import { CopySharedDialog, type CopyTarget } from "./CopySharedDialog.tsx";
import { sharedCopy } from "./shared-rules-copy.ts";
import { detailViewOf, listStateOf, pageStateOfDetail, type SharedPageState } from "./shared-rules-logic.ts";
import { SharedRuleSetGone, useRefreshOwnSets, useRefreshShared, useSharedRuleSet, useSharedRuleSets } from "./use-shared-rules.ts";
import styles from "./SharedRulesPage.module.css";

const route = getRouteApi("/worklog-assistant/shared-rules");

const targetOf = (s: SharedRuleSetSummaryDto): CopyTarget => ({ id: s.id, name: s.name, ownerName: s.ownerName, version: s.version });

/** Hộp Copy đang mở và nút đã mở nó (trả focus khi đóng). */
interface OpenCopy {
  readonly target: CopyTarget;
  readonly opener: HTMLElement | null;
}

/**
 * `/worklog-assistant/shared-rules` (100): bộ rule người khác share. Không `?set` → danh sách; `?set=<id>` → chi tiết (chỉ đọc). Hộp Copy ở
 * cấp trang (không bị huỷ khi chi tiết tải lại). Không mục nav riêng: mục "Kết nối Jira" sáng ở trang này (như trang bộ rule).
 */
export function SharedRulesPage() {
  const param = setParamOf(route.useSearch().set);
  const navigate = useNavigate();
  const idBase = useId();
  const ownSets = useRuleSets();
  // Đang xem chi tiết: copy `share_changed` / `404` tải lại cả chi tiết (query tắt, phải gọi tường minh).
  const refreshShared = useRefreshShared(param.kind === "id" ? param.id : null);
  const refreshOwnSets = useRefreshOwnSets();
  const [copy, setCopy] = useState<OpenCopy | null>(null);
  // Copy gặp `404` ở danh sách: báo "không còn được share" trên danh sách (tới khi rời trang).
  const [listGone, setListGone] = useState(false);
  const pendingFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = pendingFocus.current;
    if (el === null || copy !== null) return;
    pendingFocus.current = null;
    if (el.isConnected) el.focus();
  });

  const openCopy = (target: CopyTarget, opener: HTMLElement | null): void => setCopy({ target, opener });
  const closeCopy = (): void => {
    pendingFocus.current = copy?.opener ?? null;
    setCopy(null);
  };

  const dialog =
    copy !== null ? (
      <CopySharedDialog
        key={`${copy.target.id}-${copy.target.version}`}
        target={copy.target}
        ownSets={ownSets.data ?? []}
        idBase={idBase}
        onCancel={closeCopy}
        onCopied={async (newId) => {
          await refreshOwnSets();
          setCopy(null);
          void navigate({ to: "/worklog-assistant/rules", search: { set: newId } });
        }}
        onGone={() => {
          setCopy(null);
          if (param.kind !== "id") setListGone(true);
          void refreshShared();
        }}
        onShareChanged={() => void refreshShared()}
      />
    ) : null;

  if (param.kind === "id") return <DetailMode key={param.id} id={param.id} dialog={dialog} onCopy={openCopy} />;
  if (param.kind === "invalid") return <Layout state="ready" dialog={dialog}><Gone /></Layout>;
  return <ListMode gone={listGone} dialog={dialog} onCopy={openCopy} />;
}

function Layout({ state, dialog, children }: { readonly state: SharedPageState; readonly dialog: ReactNode; readonly children: ReactNode }) {
  return (
    <PageLayout
      topbar={
        <>
          <WorklogTrail parent={rulesTitle} to="/worklog-assistant/rules" title={sharedCopy.title} />
          <TopbarActions>
            <Link to="/worklog-assistant/rules" search={{}} className={`${styles.topLink} t-ui`} data-testid="worklog-shared-mine-link">
              <IconChevronLeft size={14} />
              {sharedCopy.mineLink}
            </Link>
          </TopbarActions>
        </>
      }
      data-testid="worklog-shared-rules"
      data-state={state}
    >
      <div className={styles.body}>{children}</div>
      {dialog}
    </PageLayout>
  );
}

/** Phần giới thiệu; ở danh sách nói thêm vì sao không thấy bộ của mình (191 B8). */
function Note({ list = false }: { readonly list?: boolean }) {
  return (
    <div className={`${styles.note} t-meta`}>
      <div className={styles.noteText} data-testid="worklog-shared-note">
        {sharedCopy.note.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      {list ? <p data-testid="worklog-shared-own-note">{sharedCopy.ownNote}</p> : null}
    </div>
  );
}

function LoadError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <Notice
      variant="error"
      role="alert"
      flush
      testId="worklog-shared-error"
      title={sharedCopy.loadError.title}
      actions={
        <Button variant="secondary" data-testid="worklog-shared-retry" onClick={onRetry}>
          {sharedCopy.loadError.retry}
        </Button>
      }
    >
      <p>{sharedCopy.loadError.body}</p>
    </Notice>
  );
}

/** "Bộ này không còn được share" (chi tiết `404`, `?set` sai; danh sách sau copy `404`). Link về danh sách chỉ ở chi tiết. */
function Gone({ withLink = true }: { readonly withLink?: boolean }) {
  return (
    <Notice
      role="status"
      flush
      testId="worklog-shared-gone"
      title={sharedCopy.gone.title}
      {...(withLink
        ? {
            actions: (
              <Link to="/worklog-assistant/shared-rules" search={{}} className={`${styles.buttonLink} ${styles.secondary}`} data-testid="worklog-shared-list-link">
                {sharedCopy.gone.link}
              </Link>
            ),
          }
        : {})}
    >
      <p>{sharedCopy.gone.body}</p>
    </Notice>
  );
}

interface ModeProps {
  readonly dialog: ReactNode;
  readonly onCopy: (target: CopyTarget, opener: HTMLElement | null) => void;
}

function ListMode({ gone, dialog, onCopy }: ModeProps & { readonly gone: boolean }) {
  const list = useSharedRuleSets();
  const state = listStateOf({ hasData: list.data !== undefined, isError: list.isError });
  return (
    <Layout state={state} dialog={dialog}>
      <Note list />
      {gone ? <Gone withLink={false} /> : null}
      {list.data === undefined ? (
        state === "error" ? (
          <LoadError onRetry={() => void list.refetch()} />
        ) : (
          <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-shared-loading">
            {sharedCopy.loading}
          </p>
        )
      ) : list.data.length === 0 ? (
        <div className={styles.empty}>
          <p className="t-body" data-testid="worklog-shared-empty">
            {sharedCopy.empty}
          </p>
        </div>
      ) : (
        <ul className={styles.list} aria-label={sharedCopy.listLabel}>
          {list.data.map((s) => (
            <li key={s.id} className={styles.card} data-testid="worklog-shared-rule" data-id={s.id}>
              <div className={styles.cardText}>
                <h2 className={`${styles.cardName} t-body-strong`}>{s.name}</h2>
                <p className={`${styles.muted} ${styles.num} t-meta`}>
                  <span data-testid="worklog-shared-rule-owner">{sharedCopy.card.owner(s.ownerName)}</span>
                  {" · "}
                  {sharedCopy.card.meta(s.version, vnTimeLabel(s.sharedAt), s.projectCount)}
                </p>
              </div>
              <div className={styles.cardActions}>
                <Link
                  to="/worklog-assistant/shared-rules"
                  search={{ set: s.id }}
                  className={`${styles.buttonLink} ${styles.secondary}`}
                  aria-label={sharedCopy.card.viewLabel(s.name, s.ownerName)}
                  data-testid="worklog-shared-rule-view"
                >
                  {sharedCopy.card.view}
                </Link>
                <Button
                  variant="secondary"
                  aria-haspopup="dialog"
                  aria-label={sharedCopy.card.copyLabel(s.name, s.ownerName)}
                  data-testid="worklog-shared-rule-copy"
                  onClick={(e) => onCopy(targetOf(s), e.currentTarget)}
                >
                  {sharedCopy.card.copy}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}

function DetailMode({ id, dialog, onCopy }: ModeProps & { readonly id: number }) {
  const detail = useSharedRuleSet(id);
  const view = detailViewOf({ hasData: detail.data !== undefined, gone: detail.error instanceof SharedRuleSetGone, isError: detail.isError });
  return (
    <Layout state={pageStateOfDetail(view)} dialog={dialog}>
      {view.kind === "gone" ? (
        <Gone />
      ) : view.kind === "error" ? (
        <LoadError onRetry={() => void detail.refetch()} />
      ) : view.kind === "loading" || detail.data === undefined ? (
        <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-shared-loading">
          {sharedCopy.loadingDetail}
        </p>
      ) : (
        <Detail ruleSet={detail.data} onCopy={onCopy} />
      )}
    </Layout>
  );
}

function Detail({ ruleSet, onCopy }: { readonly ruleSet: SharedRuleSetDto; readonly onCopy: ModeProps["onCopy"] }) {
  return (
    <section className={styles.detail} data-testid="worklog-shared-detail" data-id={ruleSet.id} data-version={ruleSet.version} aria-labelledby={`shared-detail-${ruleSet.id}`}>
      <Link to="/worklog-assistant/shared-rules" search={{}} className={`${styles.backLink} t-ui`} data-testid="worklog-shared-list-link">
        <IconChevronLeft size={14} />
        {sharedCopy.detail.back}
      </Link>
      <div className={styles.detailHead}>
        <div className={styles.cardText}>
          <h2 id={`shared-detail-${ruleSet.id}`} className={`${styles.detailName} t-title-page`}>
            {ruleSet.name}
          </h2>
          <p className={`${styles.muted} ${styles.num} t-meta`}>
            <span data-testid="worklog-shared-detail-owner">{sharedCopy.detail.owner(ruleSet.ownerName)}</span>
            {" · "}
            {sharedCopy.detail.meta(ruleSet.version, vnTimeLabel(ruleSet.sharedAt), ruleSet.projectCount)}
          </p>
        </div>
        <div className={styles.detailActions}>
          <Button variant="primary" aria-haspopup="dialog" data-testid="worklog-shared-rule-copy" onClick={(e) => onCopy(targetOf(ruleSet), e.currentTarget)}>
            {sharedCopy.card.copy}
          </Button>
        </div>
      </div>
      <Note />
      <SharedRuleSetView ruleSet={ruleSet} testIdPrefix="worklog-shared-detail" withHeader={false} headingLevel={3} />
    </section>
  );
}
