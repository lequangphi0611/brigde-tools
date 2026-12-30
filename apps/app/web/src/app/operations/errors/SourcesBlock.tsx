import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../../../shared/ui/Button.tsx";
import { More } from "../../../shared/ui/More.tsx";
import { toolDisplayName } from "../../admin/invites/invite-logic.ts";
import { tools as registry } from "../../tool-registry.ts";
import { CopyButton } from "../CopyButton.tsx";
import { messagePrefillState } from "../messages/prefill.ts";
import ops from "../Operations.module.css";
import type { ErrorOverviewDto, SourceErrorsDto } from "./api.ts";
import { errorsCopy } from "./errors-copy.ts";
import { appCopyText, codeEntry, isService, recipientsOf, sourceLines } from "./errors-logic.ts";
import styles from "./Errors.module.css";
import { outageMessage } from "./message-body.ts";

const copy = errorsCopy.from;
const toolName = (id: string): string => (id === "app" ? "Toàn app" : toolDisplayName(registry, id));

/** Lỗi đến từ đâu: hệ ngoài, người dùng thao tác bị từ chối, hay app. */
export function SourcesBlock({ overview, viewer }: { readonly overview: ErrorOverviewDto; readonly viewer: string | null }) {
  return (
    <section className={ops.section} data-testid="errors-sources" aria-labelledby="errors-sources-heading">
      <h2 id="errors-sources-heading" className="t-title-section">
        {overview.total === 0 ? copy.weekTitle : copy.title}
      </h2>
      <p className={`${ops.sub} t-meta`}>{copy.lead}</p>
      <table className={`${ops.table} ${ops.stack}`}>
        <thead className="t-label">
          <tr>
            <th scope="col" className={ops.nameColumn}>
              {copy.columns.source}
            </th>
            {[copy.columns.people, copy.columns.today, copy.columns.week].map((label) => (
              <th key={label} scope="col" className={styles.countColumn}>
                {label}
              </th>
            ))}
            <th scope="col">{copy.columns.todo}</th>
          </tr>
        </thead>
        <tbody className="t-body">
          {overview.sources.map((source) => (
            <Row key={source.source} source={source} overview={overview} viewer={viewer} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Row({ source, overview, viewer }: { readonly source: SourceErrorsDto; readonly overview: ErrorOverviewDto; readonly viewer: string | null }) {
  const id = source.source;
  const name = errorsCopy.sources[id];
  const counts = [
    [copy.columns.people, source.people.length, "errors-source-people"],
    [copy.columns.today, source.today, "errors-source-today"],
    [copy.columns.week, source.week, "errors-source-week"],
  ] as const;
  return (
    <tr data-testid="errors-source" data-source={id}>
      <th scope="row" className={`${ops.name} t-body-strong`}>
        {name}
      </th>
      {counts.map(([label, n, testId]) => (
        <td key={testId} className={ops.cell}>
          <span className={`${ops.toolLabel} t-meta`}>{label}</span>
          <span className={ops.value} data-testid={testId}>
            {n}
          </span>
        </td>
      ))}
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.todo}</span>
        <div className={styles.todo}>
          <div data-testid="errors-source-text">
            {sourceLines(source, overview).map((line) => (
              <p key={line.text}>
                {line.text}
                {line.fixLink ? (
                  <>
                    <Link to="/admin/ai-settings" data-testid="errors-fix-link">
                      {errorsCopy.todo.fixLink}
                    </Link>
                    .
                  </>
                ) : null}
              </p>
            ))}
          </div>
          <Report source={source} overview={overview} viewer={viewer} />
          <div className={styles.mores}>
            <People source={source} viewer={viewer} />
            <Codes source={source} today={overview.today} />
          </div>
        </div>
      </td>
    </tr>
  );
}

/** "Báo N người": chỉ khi hệ đó có sự cố trong hôm nay và còn người nhận. */
function Report({ source, overview, viewer }: { readonly source: SourceErrorsDto; readonly overview: ErrorOverviewDto; readonly viewer: string | null }) {
  const navigate = useNavigate();
  const service = source.source;
  if (!isService(service)) return null;
  const outages = overview.outages.filter((o) => o.service === service);
  const people = recipientsOf(source.people, viewer);
  if (outages.length === 0 || people.length === 0) return null;
  const report = (): void => {
    const body = outageMessage(service, outages, overview.today, [...new Set(source.errors.map((e) => toolName(e.tool)))]);
    void navigate({ to: "/admin/messages", state: messagePrefillState({ people, body, level: "important" }) as never });
  };
  return (
    <div>
      <Button data-testid="errors-message" data-source={service} aria-label={copy.reportLabel(people.length, errorsCopy.services[service])} onClick={report}>
        {copy.report(people.length)}
      </Button>
    </div>
  );
}

function People({ source, viewer }: { readonly source: SourceErrorsDto; readonly viewer: string | null }) {
  if (source.people.length === 0) return null;
  return (
    <More summary={copy.showPeople(source.people.length)} testId="errors-people-toggle">
      <ul className={styles.plain} data-testid="errors-people">
        {source.people.map((p) => (
          <li key={p.userId}>
            <Link to="/admin/errors/$userId" params={{ userId: String(p.userId) }} data-testid="errors-person-link">
              {p.username}
            </Link>
            {p.username === viewer ? ` ${copy.you}` : null}
            {p.locked ? ` ${copy.locked}` : null}
          </li>
        ))}
      </ul>
      {source.source === "jira" ? <p className={`${ops.muted} t-meta`}>{copy.jiraNote}</p> : null}
    </More>
  );
}

function Codes({ source, today }: { readonly source: SourceErrorsDto; readonly today: string }) {
  if (source.errors.length === 0) return null;
  return (
    <More summary={copy.showCodes(source.errors.length + source.moreErrors)}>
      <ul className={styles.codes} data-testid="errors-codes">
        {source.errors.map((group) => {
          const entry = codeEntry(group, source.source, toolName);
          return (
            <li key={`${group.tool} ${group.kind} ${group.code} ${group.source}`} data-testid="errors-code" data-code={group.code}>
              <p className="t-body-strong">{entry.label ?? <span className="t-code">{group.code}</span>}</p>
              {entry.note !== null ? <p className="t-meta">{entry.note}</p> : null}
              <p className={`${ops.muted} t-meta`}>{entry.meta}</p>
              {entry.starts !== null ? <p className={`${ops.muted} t-meta`}>{entry.starts}</p> : null}
              {entry.label !== null ? <p className="t-code">{group.code}</p> : null}
              <p className={`${ops.muted} t-code`}>{group.source}</p>
            </li>
          );
        })}
      </ul>
      {source.moreErrors > 0 ? (
        <p className={`${ops.muted} t-meta`} data-testid="errors-more-codes">
          {errorsCopy.code.more(source.moreErrors)}
        </p>
      ) : null}
      {source.source === "app" ? (
        <div className={ops.actions}>
          <CopyButton label={errorsCopy.code.copy} testId="errors-copy" text={appCopyText(today, source, toolName)} />
        </div>
      ) : null}
    </More>
  );
}
