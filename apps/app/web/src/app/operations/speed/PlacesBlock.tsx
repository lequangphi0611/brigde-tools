import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { outageMessage } from "../errors/message-body.ts";
import { messagePrefillState } from "../messages/prefill.ts";
import ops from "../Operations.module.css";
import { ToldLine } from "../ToldLine.tsx";
import { reportAria, reportLabel } from "../told.ts";
import type { SpeedOverviewDto } from "./api.ts";
import { placesOf, type PlaceView } from "./places-logic.ts";
import { speedCopy } from "./speed-copy.ts";
import { SpeedChart } from "./SpeedChart.tsx";
import { SpeedThresholdsBlock } from "./SpeedThresholdsBlock.tsx";
import styles from "./Speed.module.css";

const copy = speedCopy.places;

interface PlacesBlockProps {
  readonly overview: SpeedOverviewDto;
  /** Giờ của lần tải được gần nhất. */
  readonly updatedAt: number;
  readonly viewer: string | null;
}

/** Từng chỗ trong 7 ngày qua: hệ ngoài, hàng đợi dịch, app. */
export function PlacesBlock({ overview, updatedAt, viewer }: PlacesBlockProps) {
  const navigate = useNavigate();
  /** Sang Nhắn tin với đúng những người bị ảnh hưởng, chưa gửi. */
  const report = ({ message }: PlaceView): void => {
    const outage = overview.services.find((s) => s.service === message?.service)?.outage;
    if (message === null || outage === null || outage === undefined) return;
    const suggested = outageMessage(message.service, [outage], overview.today, []);
    void navigate({ to: "/admin/messages", state: messagePrefillState({ people: message.people, ...suggested, level: "important" }) as never });
  };
  return (
    <section className={ops.section} data-testid="speed-places" aria-labelledby="speed-places-heading">
      <h2 id="speed-places-heading" className="t-title-section">
        {copy.title}
      </h2>
      <SpeedThresholdsBlock thresholds={overview.thresholds} updatedAt={updatedAt} />
      <p className={`${ops.sub} t-meta`}>{copy.howToRead}</p>
      <ul className={styles.places}>
        {placesOf(overview, viewer).map((place) => (
          <Place key={place.id} place={place} onReport={report} />
        ))}
      </ul>
    </section>
  );
}

function Place({ place, onReport }: { readonly place: PlaceView; readonly onReport: (place: PlaceView) => void }) {
  const { id, name, badge, lines, chart, message } = place;
  return (
    <li className={styles.place} data-testid="speed-place" data-place={id} data-attention={place.attention}>
      <div className={styles.side}>
        <div className={ops.actions}>
          <h3 className="t-body-strong">{name}</h3>
          <StatusBadge tone={badge.tone} data-testid="speed-place-state">
            {badge.text}
          </StatusBadge>
        </div>
        <div data-testid="speed-place-text">
          {lines.map((line, i) => (
            <p key={line.text} className={i === 0 || line.idleBoards ? "t-body" : `${ops.muted} t-meta`} data-testid={line.idleBoards ? "speed-idle-boards" : undefined}>
              {line.strong !== undefined ? <strong>{line.strong}</strong> : null}
              {line.text}
            </p>
          ))}
        </div>
        {place.told ? <ToldLine text={place.told} testId="speed-told" /> : null}
        {message !== null || place.errorsLink || place.queueLink ? (
          <div className={ops.actions}>
            {message !== null ? (
              <Button data-testid="speed-message" data-service={message.service} aria-label={reportAria(message.people.length, name, message.partial)} onClick={() => onReport(place)}>
                {reportLabel(message.people.length, message.partial)}
              </Button>
            ) : null}
            {place.errorsLink ? (
              <Link to="/admin/errors" className="t-ui" data-testid="speed-errors-link" aria-label={copy.errorsLinkLabel(name)}>
                {copy.errorsLink}
              </Link>
            ) : null}
            {place.queueLink ? (
              <Link to="/queue" className="t-ui" data-testid="speed-queue-link">
                {copy.queueLink}
              </Link>
            ) : null}
            {place.lines.some((line) => line.idleBoards) ? (
              <Link to="/admin/data" className="t-ui" data-testid="speed-data-link">
                {copy.dataLink}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
      <SpeedChart chart={chart} />
    </li>
  );
}
