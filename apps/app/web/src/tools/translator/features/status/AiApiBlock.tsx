import type { EnvironmentDto } from "./api.ts";
import { Fact, Facts } from "./Facts.tsx";
import { ProblemBox } from "./ProblemBox.tsx";
import { AI_API_CHECKING, AI_API_NEVER, AI_API_OK, AI_API_TITLE, AI_MODEL_WARNING, aiApiBadge, aiApiData, aiApiProblem, aiApiResult, aiApiState } from "./status-labels.ts";
import { StatusSection } from "./StatusSection.tsx";
import { StatusTime } from "./StatusTime.tsx";
import styles from "./AiApiBlock.module.css";

interface AiApiBlockProps {
  readonly environment: EnvironmentDto;
  readonly now: Date;
}

/** Khối "API (LiteLLM)" (072): kết quả gọi thử `GET /v1/models` bằng credential đã lưu, chỉ khi đang dịch qua API. */
export function AiApiBlock({ environment, now }: AiApiBlockProps) {
  const state = aiApiState(environment);
  const api = aiApiResult(environment);
  return (
    <StatusSection id="status-ai-api-title" title={AI_API_TITLE} testId="status-ai-api" badge={aiApiBadge(state)} {...aiApiData(environment)}>
      {state === "never" ? <p className="t-meta">{AI_API_NEVER}</p> : null}
      {state === "checking" ? <p className="t-meta">{AI_API_CHECKING}</p> : null}
      {api?.status === "ok" ? <p className={`${styles.muted} t-meta`}>{AI_API_OK}</p> : null}
      {api?.status === "ok" && !api.modelListed ? (
        <div data-testid="status-ai-api-model-warning">
          <ProblemBox problem={AI_MODEL_WARNING} tone="warning" messageTestId="status-ai-api-model-warning-title" hintTestId="status-ai-api-model-warning-hint" />
        </div>
      ) : null}
      {api !== null && api.status !== "ok" ? (
        <ProblemBox problem={aiApiProblem(api)} tone="failed" messageTestId="status-ai-api-message" hintTestId="status-ai-api-hint" />
      ) : null}
      {api !== null && environment.checkedAt !== null ? (
        <Facts>
          <Fact label="Kiểm lúc" testId="status-ai-api-checked-at">
            <StatusTime iso={environment.checkedAt} now={now} />
          </Fact>
        </Facts>
      ) : null}
    </StatusSection>
  );
}
