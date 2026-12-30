import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import type { PersonDto, UsageOverviewDto } from "./api.ts";
import { PeopleTable } from "./PeopleTable.tsx";
import { usageCopy as copy } from "./usage-copy.ts";
import { askRecipients, emptyText, undecidedRows, type UndecidedRow } from "./usage-logic.ts";
import ops from "../Operations.module.css";
import styles from "./UsagePage.module.css";

interface PeopleGroupsProps {
  readonly overview: UsageOverviewDto;
  readonly viewer: string | null;
  readonly onAsk: (people: ReadonlyArray<{ readonly userId: number; readonly username: string }>, body: string) => void;
}

/** Bốn danh sách: Chưa bắt đầu, Lâu không dùng, Chưa xếp (ẩn khi trống), Đang dùng (dài nhất nên đứng cuối). */
export function PeopleGroups({ overview, viewer, onAsk }: PeopleGroupsProps) {
  const of = (group: PersonDto["group"]) => overview.people.filter((p) => p.group === group);
  const undecided = of("undecided");

  const list = (group: "not_started" | "idle" | "active", lead: ReactNode) => {
    const people = of(group);
    const recipients = group === "active" ? [] : askRecipients(people, viewer);
    return (
      <Group group={group} count={people.length}>
        {people.length === 0 ? (
          <p className={`${ops.muted} t-body`} data-testid="usage-empty">
            {emptyText(group, overview)}
          </p>
        ) : (
          <>
            <div className={ops.lead}>
              <p className={`${ops.sub} t-meta`}>{lead}</p>
              {group !== "active" && recipients.length > 0 ? (
                <Button data-testid="usage-message" onClick={() => onAsk(recipients, copy.hello[group])}>
                  {copy.ask}
                </Button>
              ) : null}
            </div>
            <PeopleTable people={people} overview={overview} viewer={viewer} />
          </>
        )}
      </Group>
    );
  };

  return (
    <>
      {list("not_started", copy.notStartedLead(overview.thresholds.startDays))}
      {list(
        "idle",
        <>
          {copy.idleLead(overview.thresholds.idleDays)}
          <MembersLink />
          {copy.idleLeadEnd}
        </>,
      )}
      {undecided.length > 0 ? (
        <Group group="undecided" count={undecided.length}>
          <p className={`${ops.sub} t-meta`}>{copy.undecidedLead}</p>
          <ul className={styles.reasons}>
            {undecidedRows(undecided, overview).map((row) => (
              <Reason key={row.reason} row={row} />
            ))}
          </ul>
        </Group>
      ) : null}
      {list("active", copy.activeLead)}
    </>
  );
}

function Group({ group, count, children }: { readonly group: PersonDto["group"]; readonly count: number; readonly children: ReactNode }) {
  const id = `usage-group-${group}`;
  return (
    <section className={ops.section} data-testid="usage-group" data-group={group} aria-labelledby={id}>
      <h2 id={id} className="t-title-section">
        {copy.groups[group]}
        {count > 0 ? <span data-testid="usage-count">{copy.count(count)}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Reason({ row }: { readonly row: UndecidedRow }) {
  return (
    <li className={styles.reason} data-testid="usage-undecided-reason" data-reason={row.reason}>
      <span className="t-body-strong">{row.title}</span>
      <span className={`${styles.names} t-body`}>{row.names.join(", ")}</span>
      <span className={`${ops.muted} t-meta`}>
        {row.explain}
        {row.reason === "no_tool" ? (
          <>
            <MembersLink />.
          </>
        ) : null}
      </span>
    </li>
  );
}

const MembersLink = () => (
  <Link to="/admin/members" data-testid="usage-members-link">
    {copy.members}
  </Link>
);
