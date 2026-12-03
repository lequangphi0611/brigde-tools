import { Link } from "@tanstack/react-router";
import type { EnvironmentDto, StatusDto } from "./api.ts";
import { Fact, Facts } from "./Facts.tsx";
import { PollProjects } from "./PollProjects.tsx";
import { ProblemBox } from "./ProblemBox.tsx";
import { RichText } from "./RichText.tsx";
import {
  overdueBody,
  overdueTitle,
  pollBadge,
  pollFailSentence,
  pollIntervalLabel,
  pollNote,
  pollReasonLine,
  pollResultLabel,
  pollState,
  showPollProjects,
} from "./status-labels.ts";
import { StatusSection } from "./StatusSection.tsx";
import { StatusTime } from "./StatusTime.tsx";

interface PollBlockProps {
  readonly poll: StatusDto["poll"];
  readonly environment: EnvironmentDto;
  readonly now: Date;
}

/** Khối Poll board: chu kỳ poll cuối, lần thành công cuối, cảnh báo trễ. */
export function PollBlock({ poll, environment, now }: PollBlockProps) {
  const state = pollState(poll);
  const last = poll.last;
  const note = last !== null ? pollNote(last.status) : null;
  return (
    <StatusSection id="status-poll-title" title="Poll board" testId="status-poll" badge={pollBadge(poll)} data-state={state}>
      {state === "idle" ? (
        <p className="t-meta" data-testid="status-poll-idle">
          Chưa có project nên app không poll board. <Link to="/" data-testid="status-poll-idle-link">Xem cách thêm project</Link>
        </p>
      ) : null}
      {state === "unknown" && last === null ? (
        <p className="t-meta" data-testid="status-poll-empty">
          Chưa có chu kỳ poll nào
        </p>
      ) : null}
      {state === "fail" && last !== null ? (
        <ProblemBox
          problem={{
            sentence: pollFailSentence(last.reason, environment.ghHost),
            hint: { text: last.reason !== undefined ? pollReasonLine(last.reason) : null, command: null },
          }}
          tone="failed"
          messageTestId="status-poll-message"
          hintTestId="status-poll-reason"
        />
      ) : null}
      {state === "overdue" ? (
        <div data-testid="status-poll-overdue">
          <ProblemBox
            problem={{ sentence: overdueTitle(poll.intervalMin), hint: { text: overdueBody(poll.intervalMin), command: null } }}
            tone="warning"
            messageTestId="status-poll-overdue-title"
            hintTestId="status-poll-overdue-hint"
          />
        </div>
      ) : null}
      {state !== "idle" && note !== null ? (
        <p className="t-meta">
          <RichText text={note} />
        </p>
      ) : null}
      <Facts>
        {state !== "idle" && last !== null ? (
          <>
            <Fact label="Chu kỳ cuối" testId="status-poll-last-at">
              <StatusTime iso={last.finishedAt} now={now} />
            </Fact>
            <Fact label="Kết quả chu kỳ cuối">
              <span data-testid="status-poll-result" data-result={last.status}>
                {pollResultLabel(last.status)}
              </span>
            </Fact>
            <Fact label="Lần thành công cuối" testId="status-poll-last-success">
              {poll.lastSuccessAt !== null ? <StatusTime iso={poll.lastSuccessAt} now={now} /> : "chưa có"}
            </Fact>
          </>
        ) : null}
        <Fact label="Chu kỳ" testId="status-poll-interval">{pollIntervalLabel(poll.intervalMin)}</Fact>
      </Facts>
      {showPollProjects(poll) ? <PollProjects projects={poll.projects} now={now} /> : null}
    </StatusSection>
  );
}

