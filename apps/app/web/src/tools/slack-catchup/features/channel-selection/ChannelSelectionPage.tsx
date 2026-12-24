import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { useIsAdmin, useViewerName } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { mayTakeFocus } from "../../shared/may-take-focus.ts";
import { ChannelList } from "./ChannelList.tsx";
import { copy } from "./channel-selection-copy.ts";
import { selectedViews, type ChannelList as ChannelListDto } from "./channel-selection-logic.ts";
import { SelectionPanel } from "./SelectionPanel.tsx";
import { selectionStore, useSelection } from "./selection-store.ts";
import { SourceBlock } from "./SourceBlock.tsx";
import { useChannelList } from "./use-channel-list.ts";
import styles from "./ChannelSelection.module.css";

/** `/slack-catchup/channels` (175f): chọn channel và khoảng ngày, kiểm tra với Slack. Không lưu gì ở server. */
export function ChannelSelectionPage() {
  const username = useViewerName();
  const query = useChannelList(username);
  const selection = useSelection();
  const list = query.data;

  useEffect(() => {
    if (username !== null) selectionStore.claim(username);
  }, [username]);

  return (
    <PageLayout topbar={<TopbarTitle>{copy.title}</TopbarTitle>} data-testid="catchup-channels-page">
      <div className={styles.body}>
        <div>
          <p className={`${styles.intro} t-meta`}>{copy.lead}</p>
          <p className={`${styles.intro} t-meta`} data-testid="catchup-channels-no-memo">{copy.noMemo}</p>
        </div>
        {list !== undefined ? (
          <Loaded list={list} listStamp={query.dataUpdatedAt} reloading={query.isFetching} failed={query.isError} reload={() => query.refetch()} />
        ) : (
          <>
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
          </>
        )}
      </div>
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
}

function Loaded({ list, listStamp, reloading, failed, reload }: LoadedProps) {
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
      selectedViews(selected, list).map(({ entry, title, workspaceName }) => ({
        ...entry,
        name: title.startsWith("#") ? title.slice(1) : entry.name,
        workspaceName,
      })),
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

  return (
    <div className={`${styles.columns} ${showPanel ? styles.withPanel : ""}`}>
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
        {unreadable.length > 0 ? (
          <div className={styles.sources} data-testid="catchup-sources">
            {unreadable.map((s) => (
              <SourceBlock key={s.workspaceId} workspaceId={s.workspaceId} name={s.name} source={s} />
            ))}
          </div>
        ) : null}
        {!noWorkspace && !noneReadable && list.channels.length === 0 ? (
          <Notice flush testId="catchup-channels-empty" title={copy.emptyTitle}>
            <p>{copy.emptyBody}</p>
          </Notice>
        ) : null}
        {hasList ? <ChannelList list={list} selected={selection.selected} fullId={fullId} /> : null}
      </section>
      {showPanel ? (
        <SelectionPanel list={list} selection={selection} listStamp={listStamp} fullId={fullId} onEmptied={() => { if (!hasList) headingRef.current?.focus(); }} />
      ) : null}
    </div>
  );
}
