import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../../admin/invites/invite-logic.ts";
import type { PersonDto, ToolTotalsDto, UsageOverviewDto } from "./api.ts";
import { UsageBars } from "./UsageBars.tsx";
import { usageCopy as copy } from "./usage-copy.ts";
import { cellView, hasAdmin, personNote } from "./usage-logic.ts";
import styles from "./UsagePage.module.css";

interface PeopleTableProps {
  readonly people: readonly PersonDto[];
  readonly overview: UsageOverviewDto;
  readonly viewer: string | null;
}

/** Bảng người × tool, dùng cho ba danh sách. Cột tool chỉ admin bỏ khi danh sách không có admin, giữ chỗ trống ở cuối để thẳng cột. */
export function PeopleTable({ people, overview, viewer }: PeopleTableProps) {
  const withAdmin = hasAdmin(people);
  const columns = overview.tools.filter((t) => withAdmin || !t.adminOnly);
  const blanks = overview.tools.filter((t) => !columns.includes(t));
  return (
    <table className={styles.people} data-testid="usage-people">
      <thead className="t-label">
        <tr>
          <th scope="col" className={styles.nameColumn}>
            {copy.personColumn}
          </th>
          {columns.map((t) => (
            <th key={t.tool} scope="col">
              {t.adminOnly ? copy.adminColumn(toolDisplayName(registry, t.tool)) : toolDisplayName(registry, t.tool)}
            </th>
          ))}
          {blanks.map((t) => (
            <td key={t.tool} />
          ))}
        </tr>
      </thead>
      <tbody>
        {people.map((p) => {
          const note = personNote(p, viewer);
          return (
            <tr key={p.userId} data-testid="usage-person" data-user-id={p.userId}>
              <th scope="row" className={styles.name}>
                <span className="t-body-strong" data-testid="usage-person-name">
                  {p.username}
                </span>
                {note !== null ? (
                  <span className={`${styles.block} ${styles.muted} t-meta`} data-testid="usage-person-note">
                    {note}
                  </span>
                ) : null}
              </th>
              {columns.map((t) => (
                <Cell key={t.tool} tool={t} person={p} countedSince={overview.countedSince} />
              ))}
              {blanks.map((t) => (
                <td key={t.tool} className={styles.blank} />
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Cell({ tool, person, countedSince }: { readonly tool: ToolTotalsDto; readonly person: PersonDto; readonly countedSince: string | null }) {
  const use = person.tools.find((u) => u.tool === tool.tool);
  const view = cellView(use, countedSince);
  return (
    <td className={styles.cell} data-testid="usage-cell" data-tool={tool.tool} data-state={view.state}>
      <span className={`${styles.toolLabel} t-meta`}>{toolDisplayName(registry, tool.tool)}</span>
      {view.state === "none" && tool.adminOnly ? (
        <span className="sr-only">{view.title}</span>
      ) : (
        <span className={styles.value}>
          <span className={`${styles.state} t-meta`}>{view.title}</span>
          {view.sub !== null ? <span className={`${styles.block} ${styles.muted} t-meta`}>{view.sub}</span> : null}
          {use !== undefined ? <UsageBars uses={use.uses} /> : null}
        </span>
      )}
    </td>
  );
}
