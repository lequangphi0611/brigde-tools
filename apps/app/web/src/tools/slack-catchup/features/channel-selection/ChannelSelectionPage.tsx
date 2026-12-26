import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useIsAdmin, useViewerName } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { mayTakeFocus } from "../../shared/may-take-focus.ts";
import { AiNotice, ConfirmDialog, MemoSection, rerunDraft, useCreateMemo, useMemoLatest, type Memo, type RerunBlock } from "../memo-run/index.ts";
import { ChannelList } from "./ChannelList.tsx";
import { copy } from "./channel-selection-copy.ts";
import { selectedViews, type ChannelList as ChannelListDto } from "./channel-selection-logic.ts";
import { SelectionPanel, type CreateOutcome, type PanelCreate } from "./SelectionPanel.tsx";
import { selectionStore, useSelection } from "./selection-store.ts";
import { SourceBlock } from "./SourceBlock.tsx";
import { useChannelList } from "./use-channel-list.ts";
import styles from "./ChannelSelection.module.css";

/** `/slack-catchup/channels`: chọn channel và khoảng ngày (175f), tạo và theo dõi memo (176f). Đổi tài khoản thì dựng lại từ đầu. */
export function ChannelSelectionPage() {
  const username = useViewerName();
  return <Page key={username ?? ""} username={username} />;
}

function Page({ username }: { readonly username: string | null }) {
  const query = useChannelList(username);
  const latest = useMemoLatest(username);
  const selection = useSelection();
  const isAdmin = useIsAdmin();
  const list = query.data;
  const memo = latest.data?.memo ?? null;
  const busy = latest.data?.busy === true;
  const aiReason = latest.data?.aiUnavailable ?? null;

  useEffect(() => {
    if (username !== null) selectionStore.claim(username);
  }, [username]);

  const [outcome, setOutcome] = useState<CreateOutcome | null>(null);
  const [memoFocus, setMemoFocus] = useState(0);
  const [aiFocus, setAiFocus] = useState(false);
  const listStamp = useRef(query.dataUpdatedAt);
  listStamp.current = query.dataUpdatedAt;
  const dismissOutcome = useCallback(() => setOutcome((o) => (o === null || o.dismissed ? o : { ...o, dismissed: true })), []);

  const create = useCreateMemo({
    username,
    beforeSend: (draft) => {
      dismissOutcome();
      setAiFocus(false);
      if (draft.mode === "rerun") {
        selectionStore.replace({
          selected: draft.channels,
          from: draft.from,
          to: draft.to,
          callNames: draft.callNames.join(", "),
        });
      }
    },
    onSettled: (settled, draft) => {
      const { revision } = selectionStore.get();
      const input = { channels: draft.channels.map(({ workspaceId, channelId }) => ({ workspaceId, channelId })), from: draft.from, to: draft.to };
      setOutcome((o) => ({ seq: (o?.seq ?? 0) + 1, settled, input, revision, listStamp: listStamp.current, dismissed: false }));
      if (settled.kind === "created") setMemoFocus((n) => n + 1);
      if (settled.kind === "ai_unavailable") setAiFocus(true);
    },
  });

  // Người khác vừa xong, hoặc memo của chính mình đang chạy: câu "chưa tạo được" đã cũ.
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy && outcome?.settled.kind === "memo_running") dismissOutcome();
    wasBusy.current = busy;
  }, [busy, outcome, dismissOutcome]);
  const running = memo?.status === "running";
  useEffect(() => {
    if (running) dismissOutcome();
  }, [running, dismissOutcome]);

  const rerun = (old: Memo, opener: HTMLElement): void => {
    if (list === undefined) return;
    const draft = rerunDraft(old, { ...selection, to: selection.to ?? list.limits.today, toUntouched: selection.to === null });
    if (draft !== null) create.open(draft, opener);
  };
  const rerunBlock: RerunBlock | null =
    aiReason !== null ? "ai" : list === undefined ? (query.isError ? "channels_error" : "channels_loading") : null;

  // 191 B13: memo đã xong đứng sau danh sách channel; đang chạy hay lỗi thì trước. Chốt khi thấy memo lần đầu, để memo vừa chạy xong
  // trước mắt người dùng không nhảy chỗ.
  const [memoPlace, setMemoPlace] = useState<{ readonly id: number; readonly after: boolean } | null>(null);
  if (memo !== null && memoPlace?.id !== memo.id) setMemoPlace({ id: memo.id, after: memo.status === "done" });
  const memoAfter = memo !== null && memoPlace?.after === true;

  const memoBlock = (
    <div key="memo" className={styles.memo} data-after={String(memoAfter)}>
      <MemoSection
        username={username}
        memo={memo}
        loadFailed={latest.isError}
        onRetry={() => void latest.refetch()}
        rerunBlock={rerunBlock}
        onRerun={rerun}
        focusStamp={memoFocus}
      />
    </div>
  );
  const listBlock =
    list !== undefined ? (
    <Loaded
      key="list"
      list={list}
      listStamp={query.dataUpdatedAt}
      reloading={query.isFetching}
      failed={query.isError}
      reload={() => query.refetch()}
      create={{ aiBlocked: aiReason !== null, runningBlocked: running, busy, memoShown: memo !== null, outcome, open: create.open, dismiss: dismissOutcome }}
    />
  ) : (
    <div key="list" className={styles.column}>
      {query.isError ? (
        <Notice
          variant="error"
          role="alert"
          flush
          testId="catchup-channels-error"
          title={copy.errorTitle}
          actions={<Button data-testid="catchup-channels-retry" onClick={() => void query.refetch()}>{copy.retry}</Button>}
        >
          <p>{copy.errorBody}</p>
        </Notice>
      ) : (
        <p className="t-meta" role="status" aria-busy="true" data-testid="catchup-channels-loading">{copy.loading}</p>
      )}
      {selection.selected.length > 0 ? <p className="t-meta" data-testid="catchup-channels-kept">{copy.kept}</p> : null}
    </div>
  );

  return (
    <PageLayout topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="catchup-channels-page">
      <div className={styles.body}>
        <p className={`${styles.intro} t-meta`}>{copy.lead}</p>
        <div className={styles.columns}>
          {/* Hai khối này luôn gắn, rỗng thì CSS ẩn: gỡ rồi gắn lại sẽ làm khung memo mất dạng đang chọn. */}
          <div className={styles.top}>
            {aiReason !== null ? <AiNotice reason={aiReason} isAdmin={isAdmin} focusRequested={aiFocus} onFocused={() => setAiFocus(false)} /> : null}
          </div>
          {memoAfter ? [listBlock, memoBlock] : [memoBlock, listBlock]}
        </div>
      </div>
      {create.draft !== null ? <ConfirmDialog draft={create.draft} pending={create.pending} onSubmit={create.submit} onClose={create.close} /> : null}
    </PageLayout>
  );
}

interface LoadedProps {
  readonly list: ChannelListDto;
  readonly listStamp: number;
  readonly reloading: boolean;
  /** Lần tải lại gần nhất lỗi; `list` là bản lấy trước đó. */
  readonly failed: boolean;
  readonly reload: () => Promise<unknown>;
  readonly create: PanelCreate;
}

function Loaded({ list, listStamp, reloading, failed, reload, create }: LoadedProps) {
  const selection = useSelection();
  const isAdmin = useIsAdmin();
  const titleId = useId();
  const fullId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reloadRef = useRef<HTMLSpanElement>(null);

  // Giữ tên "lần thấy cuối" của channel đã chọn, để còn gọi tên được khi nó biến mất.
  useEffect(() => {
    const { selected } = selectionStore.get();
    selectionStore.remember(
      selectedViews(selected, list).map(({ entry, name, isPrivate, workspaceName }) => ({ ...entry, name, isPrivate, workspaceName })),
    );
  }, [list]);

  // Focus sau khi nút đã bật lại. Chỉ lấy lại khi focus chưa đi đâu: người đang tìm hay chọn trong lúc tải thì để yên.
  const [reloaded, setReloaded] = useState(false);
  useEffect(() => {
    if (!reloaded || reloading) return;
    if (mayTakeFocus<Node>(document.activeElement, document.body, reloadRef.current)) reloadRef.current?.querySelector("button")?.focus();
    setReloaded(false);
  }, [reloaded, reloading]);
  const runReload = async (): Promise<void> => {
    setReloaded(false);
    await reload();
    setReloaded(true);
  };

  const unreadable = list.sources.flatMap((s) => (s.state === "ready" ? [] : [s]));
  const noWorkspace = list.sources.length === 0;
  const noneReadable = !noWorkspace && unreadable.length === list.sources.length;
  const hasList = list.channels.length > 0 && !noneReadable && !noWorkspace;
  const showPanel = hasList || selection.selected.length > 0;

  // Chỉ là chưa kết nối (không bắt buộc) thì nhường chỗ cho danh sách; có gì hỏng thì báo trước danh sách.
  const sourcesAfter = hasList && unreadable.every((s) => s.state === "not_connected");
  const sources =
    unreadable.length > 0 ? (
      <div className={styles.sources} data-testid="catchup-sources">
        {unreadable.map((s) => (
          <SourceBlock key={s.workspaceId} workspaceId={s.workspaceId} name={s.name} source={s} />
        ))}
      </div>
    ) : null;

  return (
    <>
      <section className={styles.column} aria-labelledby={titleId} data-testid="catchup-channels">
        <div className={styles.columnHead}>
          <h2 id={titleId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{copy.listTitle}</h2>
          <span ref={reloadRef}>
            <Button disabled={reloading} aria-busy={reloading ? "true" : undefined} onClick={() => void runReload()} data-testid="catchup-channels-reload">
              {reloading ? copy.reloading : copy.reload}
            </Button>
          </span>
        </div>
        {failed && !reloading ? (
          <p role="alert" className={`${styles.errorText} t-meta`} data-testid="catchup-channels-reload-error">{copy.reloadError}</p>
        ) : null}
        {noWorkspace ? (
          <Notice
            flush
            testId="catchup-channels-no-workspace"
            title={copy.noWorkspaceTitle}
            actions={
              isAdmin ? (
                <Link to="/slack-catchup/admin" className={`${styles.link} t-ui`} data-testid="catchup-channels-settings-link">{copy.openSettings}</Link>
              ) : undefined
            }
          >
            <p>{copy.noWorkspaceBody}</p>
          </Notice>
        ) : null}
        {noneReadable ? (
          <Notice flush testId="catchup-channels-none" title={copy.noneTitle}>
            <p>{copy.noneBody}</p>
          </Notice>
        ) : null}
        {sourcesAfter ? null : sources}
        {!noWorkspace && !noneReadable && list.channels.length === 0 ? (
          <Notice flush testId="catchup-channels-empty" title={copy.emptyTitle}>
            <p>{copy.emptyBody}</p>
          </Notice>
        ) : null}
        {hasList ? <ChannelList list={list} selected={selection.selected} fullId={fullId} /> : null}
        {sourcesAfter ? sources : null}
      </section>
      {showPanel ? (
        <SelectionPanel list={list} selection={selection} listStamp={listStamp} fullId={fullId} create={create} onEmptied={() => { if (!hasList) headingRef.current?.focus(); }} />
      ) : null}
    </>
  );
}
