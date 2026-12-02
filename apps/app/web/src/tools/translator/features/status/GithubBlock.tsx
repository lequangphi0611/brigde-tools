import type { EnvironmentDto } from "./api.ts";
import { Fact, Facts } from "./Facts.tsx";
import { ProblemBox } from "./ProblemBox.tsx";
import { RichText } from "./RichText.tsx";
import { githubBadge, githubProblem, githubState, GITHUB_UNKNOWN_HINT } from "./status-labels.ts";
import { StatusSection } from "./StatusSection.tsx";
import { StatusTime } from "./StatusTime.tsx";

interface GithubBlockProps {
  readonly environment: EnvironmentDto;
  readonly now: Date;
}

/** Khối GitHub: `gh` đã đăng nhập chưa (kiểm bằng nút "Kiểm lại" hoặc khi khởi động). */
export function GithubBlock({ environment, now }: GithubBlockProps) {
  const check = environment.github;
  return (
    <StatusSection id="status-github-title" title="GitHub" testId="status-github" badge={githubBadge(environment)} data-state={githubState(environment)}>
      {check === null ? (
        <p className="t-meta">
          <RichText text={GITHUB_UNKNOWN_HINT} />
        </p>
      ) : null}
      {check?.status === "fail" ? (
        <ProblemBox
          problem={githubProblem(check.reason, environment.ghHost)}
          tone="failed"
          messageTestId="status-github-message"
          messageData={{ "data-reason": check.reason }}
          hintTestId="status-github-hint"
        />
      ) : null}
      {check !== null ? (
        <Facts>
          {check.status === "ok" ? <Fact label="Tài khoản" testId="status-github-login">{check.login}</Fact> : null}
          <Fact label="Máy chủ (GH_HOST)" testId="status-github-host">{environment.ghHost}</Fact>
          {environment.checkedAt !== null ? (
            <Fact label="Kiểm lúc" testId="status-github-checked-at">
              <StatusTime iso={environment.checkedAt} now={now} />
            </Fact>
          ) : null}
        </Facts>
      ) : null}
    </StatusSection>
  );
}
