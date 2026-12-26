import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevron } from "../../../../shared/ui/Icons.tsx";
import type { Disclosure } from "./MemoAppendix.tsx";
import { readerCopy } from "./memo-reader-copy.ts";
import type { ItemView, NoteGroup, PointView, UnsortedPoint } from "./memo-reader-logic.ts";
import { Origin } from "./Origin.tsx";
import { jumpTo } from "./page-parts.tsx";
import styles from "./MemoReader.module.css";

interface GroupSectionProps {
  readonly group: NoteGroup;
  readonly items: readonly ItemView[];
  /** Chỉ nhóm đang chờ. */
  readonly unsorted: readonly UnsortedPoint[];
  readonly uncoveredMentions: number;
  readonly memoTo: string;
  readonly disclosure: Disclosure;
}

export function GroupSection({ group, items, unsorted, uncoveredMentions, memoTo, disclosure }: GroupSectionProps) {
  const headingId = `memo-group-${group}`;
  const waiting = group === "waiting_on_me";
  return (
    <section className={waiting ? styles.waiting : styles.group} aria-labelledby={headingId} data-testid="catchup-group" data-group={group}>
      <h2 id={headingId} tabIndex={-1} className={`${styles.plainHeading} t-title-section`}>
        {readerCopy.groups[group]} <span className={styles.muted}>{items.length}</span>
      </h2>
      {items.length > 0 ? (
        <ul className={styles.items}>
          {items.map((item) => (
            <li key={item.key} className={styles.item} data-testid="catchup-item">
              <Item item={item} memoTo={memoTo} disclosure={disclosure} />
            </li>
          ))}
        </ul>
      ) : waiting ? (
        <p className="t-body" data-testid="catchup-waiting-none">{unsorted.length > 0 ? readerCopy.onlyMoved : readerCopy.nothingWaiting}</p>
      ) : null}
      {unsorted.length > 0 ? (
        <div className={styles.unsorted} data-testid="catchup-waiting-unsorted">
          <h3 className={`${styles.plainHeading} t-body-strong`}>{readerCopy.unsortedTitle}</h3>
          <p className={`${styles.muted} t-meta`}>{readerCopy.unsortedBody}</p>
          <ul className={styles.items}>
            {unsorted.map((point) => (
              <li key={point.code} className={styles.point} data-testid="catchup-point" data-group={point.group}>
                <Point point={point} note={point.where} memoTo={memoTo} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {uncoveredMentions > 0 ? (
        <div className={styles.line} data-testid="catchup-waiting-mentions">
          <span className="t-meta">{readerCopy.waitingMentions(uncoveredMentions)}</span>
          <Button variant="ghost" flush="start" onClick={() => jumpTo("memo-mentions")} data-testid="catchup-waiting-mentions-link">{readerCopy.waitingMentionsLink}</Button>
        </div>
      ) : null}
    </section>
  );
}

function Item({ item, memoTo, disclosure }: { readonly item: ItemView; readonly memoTo: string; readonly disclosure: Disclosure }) {
  const detailId = useId();
  const key = `item:${item.key}`;
  const open = disclosure.isOpen(key);
  // Mục của memo chưa ghép là chính một ý: đủ mọi nguồn, không có gì để mở.
  const plainPoint = item.points.length === 0;
  return (
    <>
      <p className={`${styles.wrap} t-body`} data-testid="catchup-item-text">{item.text}</p>
      {item.heads.length > 0 ? (
        <div className={`${styles.line} t-meta`}>
          {item.heads.map((head) => (
            <span key={head.label} className={styles.pair}>
              <span className={styles.muted}>{`${head.name.place}${head.sources.length > 0 ? "," : ""}`}</span>
              {head.sources.map((source, i) => (
                <Origin key={i} source={source} channel={head.name.title} memoTo={memoTo} thread={plainPoint} />
              ))}
            </span>
          ))}
          {plainPoint ? null : (
            <button type="button" className={styles.more} aria-expanded={open} aria-controls={detailId} onClick={() => disclosure.toggle(key)} data-testid="catchup-item-toggle">
              {readerCopy.openItem(item.more)}
              <IconChevron size={14} />
            </button>
          )}
        </div>
      ) : null}
      {plainPoint ? null : (
        <ul id={detailId} className={styles.detail} hidden={!open}>
          {open
            ? item.points.map((point) => (
                <li key={point.code} className={styles.point} data-testid="catchup-point" data-group={point.group}>
                  <Point point={point} memoTo={memoTo} />
                </li>
              ))
            : null}
        </ul>
      )}
    </>
  );
}

/** Một ý: nguyên chữ, channel và mọi nguồn. `note`: câu nói thêm trước nguồn. */
export function Point({ point, note, memoTo }: { readonly point: PointView; readonly note?: string; readonly memoTo: string }) {
  return (
    <>
      <p className={`${styles.wrap} t-ui`}>{point.text}</p>
      <div className={`${styles.line} t-meta`}>
        {note !== undefined ? <span>{note}</span> : null}
        <span className={styles.muted}>{point.name.place}</span>
        {point.sources.map((source, i) => (
          <span key={i} className={styles.pair}>
            <Origin source={source} channel={point.name.title} memoTo={memoTo} thread />
          </span>
        ))}
      </div>
    </>
  );
}
