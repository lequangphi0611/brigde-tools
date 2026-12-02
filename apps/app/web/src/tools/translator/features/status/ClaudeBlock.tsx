import type { EnvironmentDto } from "./api.ts";
import { Fact, Facts } from "./Facts.tsx";
import { ProblemBox } from "./ProblemBox.tsx";
import { RichText } from "./RichText.tsx";
import { CLAUDE_OK_NOTE, CLAUDE_UNKNOWN_HINT, claudeBadge, claudeProblem, claudeState } from "./status-labels.ts";
import { StatusSection } from "./StatusSection.tsx";
import { StatusTime } from "./StatusTime.tsx";

interface ClaudeBlockProps {
  readonly environment: EnvironmentDto;
  readonly now: Date;
}

/** Khối Claude CLI: cấu hình hợp lệ và `--version` chạy được (không gọi model). */
export function ClaudeBlock({ environment, now }: ClaudeBlockProps) {
  const check = environment.claudeCli;
  return (
    <StatusSection id="status-claude-title" title="Claude CLI" testId="status-claude" badge={claudeBadge(environment)} data-state={claudeState(environment)}>
      {check === null ? (
        <p className="t-meta">
          <RichText text={CLAUDE_UNKNOWN_HINT} />
        </p>
      ) : null}
      {check !== null && check.status !== "ok" ? (
        <ProblemBox
          problem={claudeProblem(check)}
          tone="failed"
          messageTestId="status-claude-message"
          messageData={{ "data-code": check.status === "config_problem" ? check.code : check.reason }}
          hintTestId="status-claude-hint"
        />
      ) : null}
      {check?.status === "ok" ? (
        <p className="t-meta">
          <RichText text={CLAUDE_OK_NOTE} />
        </p>
      ) : null}
      {check !== null ? (
        <Facts>
          {check.status === "ok" ? <Fact label="Phiên bản" testId="status-claude-version">{check.version ?? "không đọc được"}</Fact> : null}
          <Fact label="File cấu hình" testId="status-claude-config-path">{environment.claudeCliConfigPath}</Fact>
          {environment.checkedAt !== null ? (
            <Fact label="Kiểm lúc" testId="status-claude-checked-at">
              <StatusTime iso={environment.checkedAt} now={now} />
            </Fact>
          ) : null}
        </Facts>
      ) : null}
    </StatusSection>
  );
}
