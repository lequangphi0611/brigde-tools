import { useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { copy } from "./channel-selection-copy.ts";
import {
  blockReasonOf,
  channelKey,
  filterChannels,
  searchKey,
  selectedInRow,
  type Channel,
  type ChannelList as ChannelListDto,
  type SelectedChannel,
} from "./channel-selection-logic.ts";
import { selectionStore } from "./selection-store.ts";
import styles from "./ChannelSelection.module.css";

interface ChannelListProps {
  readonly list: ChannelListDto;
  readonly selected: readonly SelectedChannel[];
  /** `id` của câu "đã đủ" trong khung lựa chọn. */
  readonly fullId: string;
}

/** Ô tìm và danh sách channel. Tìm ở trình duyệt, không gọi server. */
export function ChannelList({ list, selected, fullId }: ChannelListProps) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const searchId = useId();
  const shown = filterChannels(list.channels, query);
  const full = selected.length >= list.limits.maxChannels;
  const nameOf = (id: number): string => list.sources.find((s) => s.workspaceId === id)?.name ?? "";

  return (
    <>
      <div className={styles.search}>
        <label htmlFor={searchId} className="t-label">{copy.searchLabel}</label>
        <input
          id={searchId}
          ref={searchRef}
          type="search"
          autoComplete="off"
          spellCheck={false}
          className={`${styles.input} t-ui`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="catchup-channel-search"
        />
        <p role="status" className={`${styles.muted} t-meta`} data-testid="catchup-channel-count">
          {searchKey(query) === "" ? copy.count(list.channels.length) : copy.countFiltered(shown.length, list.channels.length)}
        </p>
      </div>
      {list.channels.every((c) => blockReasonOf(c) !== null) ? (
        <p className={`${styles.warnText} t-meta`} data-testid="catchup-channels-none-selectable">{copy.noneSelectable}</p>
      ) : null}
      {shown.length === 0 ? (
        <div className={styles.searchEmpty} data-testid="catchup-search-empty">
          <p className={`${styles.wrap} t-meta`}>{copy.searchEmpty(query.trim())}</p>
          <Button
            data-testid="catchup-search-clear"
            onClick={() => {
              setQuery("");
              searchRef.current?.focus();
            }}
          >
            {copy.clearSearch}
          </Button>
        </div>
      ) : (
        <ul className={styles.list} data-testid="catchup-channel-list">
          {shown.map((channel) => (
            <ChannelRow key={channelKey(channel)} channel={channel} selected={selected} full={full} fullId={fullId} nameOf={nameOf} />
          ))}
        </ul>
      )}
    </>
  );
}

interface ChannelRowProps {
  readonly channel: Channel;
  readonly selected: readonly SelectedChannel[];
  readonly full: boolean;
  readonly fullId: string;
  readonly nameOf: (workspaceId: number) => string;
}

function ChannelRow({ channel, selected, full, fullId, nameOf }: ChannelRowProps) {
  const id = useId();
  const nameId = `${id}-name`;
  const privateId = `${id}-private`;
  const workspaceId = `${id}-workspace`;
  const reasonId = `${id}-reason`;
  const blocked = blockReasonOf(channel);
  const entries = selectedInRow(selected, channel);
  const checked = entries.length > 0;
  // Dòng đang chọn luôn bỏ được, kể cả khi nay bị chặn.
  const disabled = !checked && (blocked !== null || full);
  const describedBy = blocked !== null ? reasonId : disabled ? fullId : undefined;
  const workspace = nameOf(channel.workspaceId);
  const also = channel.alsoInWorkspaceIds.map(nameOf);

  return (
    <li
      data-testid="catchup-channel"
      data-workspace-id={channel.workspaceId}
      data-channel-id={channel.channelId}
      data-selectable={blocked === null}
      data-selected={checked}
    >
      <label className={`${styles.row} ${checked ? styles.rowSelected : ""} ${disabled ? styles.rowDisabled : ""}`}>
        <input
          type="checkbox"
          className={styles.checkbox}
          checked={checked}
          disabled={disabled}
          onChange={() => {
            if (checked) selectionStore.remove(entries);
            else selectionStore.add({ workspaceId: channel.workspaceId, channelId: channel.channelId, name: channel.name, workspaceName: workspace, isPrivate: channel.isPrivate });
          }}
          aria-labelledby={[nameId, ...(channel.isPrivate ? [privateId] : []), workspaceId].join(" ")}
          aria-describedby={describedBy}
          data-testid="catchup-channel-checkbox"
        />
        <span className={styles.rowMain}>
          <span className={styles.rowTitle}>
            <span id={nameId} className={`${styles.name} t-ui`} data-testid="catchup-channel-name">
              {channel.name === "" ? (
                <>
                  {copy.unnamed} <span className="t-code">{channel.channelId}</span>
                </>
              ) : (
                `#${channel.name}`
              )}
            </span>
            {channel.isPrivate ? (
              <span id={privateId} className={`${styles.tag} t-meta`} data-testid="catchup-channel-private">{copy.private}</span>
            ) : null}
          </span>
          {blocked !== null ? (
            <span id={reasonId} className={`${styles.muted} t-meta`} data-testid="catchup-channel-blocked" data-reason={blocked}>
              {copy.blocked[blocked]}
            </span>
          ) : null}
        </span>
        <span id={workspaceId} className={`${styles.rowWorkspace} t-meta`} data-testid="catchup-channel-workspace">
          {also.length === 0 ? workspace : `${workspace} · ${copy.alsoIn(also)}`}
        </span>
      </label>
    </li>
  );
}
