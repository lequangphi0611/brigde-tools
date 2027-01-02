import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { CopyButton } from "../CopyButton.tsx";
import { toolName } from "../errors/tool-name.ts";
import ops from "../Operations.module.css";
import type { SlowRouteDto, SpeedOverviewDto, SpeedThresholds } from "./api.ts";
import { measuredText, numberText, percentText } from "./format.ts";
import { routesCopyText } from "./routes-logic.ts";
import { speedCopy } from "./speed-copy.ts";
import styles from "./Speed.module.css";

const copy = speedCopy.routes;

/** Việc chậm nhiều nhất trong app, kèm nút chép gửi người viết app. */
export function RoutesBlock({ overview }: { readonly overview: SpeedOverviewDto }) {
  const { thresholds, app } = overview;
  const mark = measuredText(thresholds.slowMs);
  return (
    <section className={ops.section} data-testid="speed-routes" aria-labelledby="speed-routes-heading">
      <h2 id="speed-routes-heading" className="t-title-section">
        {copy.title}
      </h2>
      <p className={`${ops.sub} t-meta`}>{copy.lead(mark, thresholds.slowPercent)}</p>
      {app.routes.length === 0 ? (
        <p className="t-body" data-testid="speed-routes-empty">
          {copy.empty(mark)}
        </p>
      ) : (
        <>
          <table className={`${ops.table} ${ops.stack}`}>
            <thead className="t-label">
              <tr>
                <th scope="col">{copy.columns.route}</th>
                <th scope="col" className={styles.countColumn}>
                  {copy.columns.slow}
                </th>
                {[copy.columns.percent, copy.columns.average, copy.columns.longest].map((label) => (
                  <th key={label} scope="col" className={styles.numberColumn}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="t-body">
              {app.routes.map((route) => (
                <Row key={`${route.tool} ${route.route}`} route={route} thresholds={thresholds} />
              ))}
            </tbody>
          </table>
          {app.moreRoutes > 0 ? (
            <p className={`${ops.muted} t-meta`} data-testid="speed-routes-more">
              {copy.more(app.moreRoutes)}
            </p>
          ) : null}
          <div className={ops.actions}>
            <CopyButton label={copy.copy} testId="speed-routes-copy" text={routesCopyText(overview, toolName)} />
          </div>
        </>
      )}
    </section>
  );
}

function Row({ route, thresholds }: { readonly route: SlowRouteDto; readonly thresholds: SpeedThresholds }) {
  const cells = [
    [copy.columns.slow, "speed-route-slow", copy.slowOf(numberText(route.slow), numberText(route.requests))],
    [copy.columns.percent, "speed-route-percent", percentText(route.percent, route.over, thresholds.slowPercent)],
    [copy.columns.average, "speed-route-average", measuredText(route.averageMs)],
    [copy.columns.longest, "speed-route-longest", measuredText(route.longestMs)],
  ] as const;
  return (
    <tr data-testid="speed-route" data-route={route.route}>
      <th scope="row" className={ops.name}>
        <span className={`${ops.block} t-code`}>{route.route}</span>
        <span className={`${ops.muted} t-meta`}>{toolName(route.tool)}</span>
      </th>
      {cells.map(([label, testId, value]) => (
        <td key={testId} className={ops.cell}>
          <span className={`${ops.toolLabel} t-meta`}>{label}</span>
          <span className={ops.value} data-testid={testId}>
            {value}
            {testId === "speed-route-percent" && route.over ? (
              <span className={ops.block}>
                <StatusBadge tone="failed" data-testid="speed-route-over">
                  {speedCopy.badge.over}
                </StatusBadge>
              </span>
            ) : null}
          </span>
        </td>
      ))}
    </tr>
  );
}
