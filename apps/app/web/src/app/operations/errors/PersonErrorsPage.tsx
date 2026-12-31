import { getRouteApi, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useViewerName } from "../../../shared/api/viewer-role.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { PageMessage } from "../../../shared/ui/PageMessage.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { messagePrefillState } from "../messages/prefill.ts";
import ops from "../Operations.module.css";
import type { PersonErrorDto, PersonErrorsDto } from "./api.ts";
import { codeLabel, codeNote } from "./code-labels.ts";
import { errorsCopy } from "./errors-copy.ts";
import styles from "./Errors.module.css";
import { LoadState } from "./LoadState.tsx";
import { personMessage } from "./message-body.ts";
import { canMessage, personAdvice, personGroups, personSummary, personTitle, type PersonGroup } from "./person-logic.ts";
import { rememberViewed } from "./return-focus.ts";
import { clockText, timeOf } from "./time-text.ts";
import { toolName } from "./tool-name.ts";
import { usePersonErrors } from "./use-errors.ts";

const route = getRouteApi("/admin/errors/$userId");
const copy = errorsCopy.person;

/** `/admin/errors/$userId` (225): từng lần lỗi hôm nay của một người, cạnh lúc hệ ngoài lỗi. */
export function PersonErrorsPage() {
  const { userId } = route.useParams();
  const router = useRouter();
  const query = usePersonErrors(userId);
  const title = useRef<HTMLHeadingElement>(null);
  const focused = useRef<string | null>(null);
  const data = query.data?.kind === "ok" ? query.data.data : null;
  const notFound = query.data?.kind === "not_found" && !query.isError;
  const missing = useRef<HTMLDivElement>(null);
  const retried = useRef(false);
  // Thử lại mà không còn người này: nút vừa biến mất, đưa focus vào thông báo.
  useEffect(() => {
    if (notFound && retried.current) missing.current?.focus();
  }, [notFound]);
  // Mở trang: focus vào tiêu đề, khi đã biết tên người.
  useEffect(() => {
    if (data === null || focused.current === userId) return;
    focused.current = userId;
    title.current?.focus();
  }, [data, userId]);
  // Rời trang để về trang Lỗi (link, nút lùi hay menu): nhớ người vừa xem.
  useEffect(
    () => () => {
      if (router.state.location.pathname === "/admin/errors") rememberViewed(userId);
    },
    [router, userId],
  );
  const trail = (
    <>
      <Link to="/admin/errors" className="t-ui" data-testid="errors-back">
        {errorsCopy.title}
      </Link>
      {notFound ? null : (
        <>
          <span className={ops.muted} aria-hidden="true">
            /
          </span>
          <TopbarTitle titleRef={title}>{personTitle(data)}</TopbarTitle>
        </>
      )}
    </>
  );
  return (
    <PageLayout topbar={trail} data-testid="person-errors-page">
      {data !== null ? (
        <Person data={data} refreshError={query.isError} />
      ) : notFound ? (
        <div ref={missing} tabIndex={-1}>
          <PageMessage title={copy.notFoundTitle} testId="person-errors-not-found" action={<Link to="/admin/errors">{copy.back}</Link>}>
            <p>{copy.notFoundBody}</p>
          </PageMessage>
        </div>
      ) : (
        <LoadState
          testId="person-errors"
          failed={query.isError}
          onRetry={() => {
            retried.current = true;
            void query.refetch();
          }}
        />
      )}
    </PageLayout>
  );
}

function Person({ data, refreshError }: { readonly data: PersonErrorsDto; readonly refreshError: boolean }) {
  const viewer = useViewerName();
  const navigate = useNavigate();
  const { userId, username } = data.person;
  const groups = personGroups(data);
  const withOutage = groups.some((g) => g.outage !== null);
  const message = (): void => {
    const body = personMessage(data, toolName);
    void navigate({ to: "/admin/messages", state: messagePrefillState({ people: [{ userId, username }], level: "important", ...(body === null ? {} : { body }) }) as never });
  };
  return (
    <div className={ops.page}>
      <div className={ops.head}>
        {refreshError ? (
          <StatusBadge tone="warning" role="status" data-testid="person-errors-refresh-error">
            {errorsCopy.refreshError}
          </StatusBadge>
        ) : null}
        <p className="t-title-page" data-testid="person-errors-summary">
          {personSummary(data)}
        </p>
        <div className={`${styles.advice} t-body`} data-testid="person-errors-advice">
          {personAdvice(data, viewer, toolName).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        {canMessage(data, viewer) ? (
          <div>
            <Button data-testid="person-errors-message" onClick={message}>
              {copy.message(username)}
            </Button>
          </div>
        ) : null}
      </div>
      {groups.length > 0 ? (
        <section className={ops.section} data-testid="person-errors" aria-labelledby="person-errors-heading">
          <h2 id="person-errors-heading" className="t-title-section">
            {withOutage ? copy.tableDuring : copy.table}
          </h2>
          <table className={`${ops.table} ${ops.stack}`}>
            <thead className="t-label">
              <tr>
                <th scope="col" className={ops.nameColumn}>
                  {copy.columns.at}
                </th>
                <th scope="col" className={styles.toolColumn}>
                  {copy.columns.tool}
                </th>
                <th scope="col">{copy.columns.error}</th>
              </tr>
            </thead>
            {groups.map((group, i) => (
              <Group key={i} group={group} today={data.today} label={withOutage} />
            ))}
          </table>
        </section>
      ) : null}
    </div>
  );
}

/** Một dải (sự cố, hoặc "không trùng" khi trang có sự cố) và các dòng dưới nó. */
function Group({ group, today, label }: { readonly group: PersonGroup; readonly today: string; readonly label: boolean }) {
  const { outage, rows } = group;
  const at = (iso: string): string => clockText(iso, today);
  return (
    <tbody className="t-body" {...(outage ? { "data-testid": "person-errors-group", "data-service": outage.service } : {})}>
      {outage !== null ? (
        <tr>
          <th scope="colgroup" colSpan={3} className={styles.band}>
            {(outage.ongoing ? copy.bandOngoing : copy.bandPast)(errorsCopy.services[outage.service], at(outage.from), at(outage.to))}
            <span className={`${ops.block} ${ops.name} t-meta`}>{copy.bandPeople(outage.people.length)}</span>
          </th>
        </tr>
      ) : label ? (
        <tr>
          <th scope="colgroup" colSpan={3} className="t-body-strong">
            {copy.outside}
          </th>
        </tr>
      ) : null}
      {rows.map((row, i) => (
        <Line key={i} row={row} />
      ))}
    </tbody>
  );
}

function Line({ row }: { readonly row: PersonErrorDto }) {
  const [first, last] = [timeOf(row.firstAt), timeOf(row.lastAt)];
  const label = codeLabel(row.code, row.kind, row.tool);
  const note = codeNote(row.code, row.source);
  return (
    <tr data-testid="person-error" data-code={row.code} data-outage={row.outage ?? "none"}>
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.at}</span>
        <span className={ops.value}>
          {first === last ? first : `${first} – ${last}`}
          {row.count > 1 ? <span className={`${ops.block} ${ops.muted} t-meta`}>{copy.times(row.count)}</span> : null}
        </span>
      </td>
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.tool}</span>
        <span className={ops.value}>{toolName(row.tool)}</span>
      </td>
      <td className={ops.cell}>
        <span className={`${ops.toolLabel} t-meta`}>{copy.columns.error}</span>
        <span className={ops.value}>
          {label !== null ? <span className={ops.block}>{label}</span> : null}
          <span className={`${ops.block} t-code`}>{row.code}</span>
          {row.kind === "system" || row.kind === "web" ? <span className={`${ops.block} ${ops.muted} t-meta`}>{copy.appError}</span> : null}
          {note !== null ? <span className={`${ops.block} ${ops.muted} t-meta`}>{note}</span> : null}
        </span>
      </td>
    </tr>
  );
}
