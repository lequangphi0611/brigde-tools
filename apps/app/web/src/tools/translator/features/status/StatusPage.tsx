import { Link } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout, TopbarActions, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { AiApiBlock } from "./AiApiBlock.tsx";
import { BackupProblem } from "./BackupProblem.tsx";
import { ClaudeBlock } from "./ClaudeBlock.tsx";
import { GithubBlock } from "./GithubBlock.tsx";
import { PollBlock } from "./PollBlock.tsx";
import { PushBlock } from "./PushBlock.tsx";
import { QueueBlock } from "./QueueBlock.tsx";
import { buildLabel } from "./build-label.ts";
import type { EnvironmentDto, StatusDto } from "./api.ts";
import { AI_PROVIDER_LINE_LABEL, AI_SETTINGS_LINK, aiProviderName, showAiApi } from "./status-labels.ts";
import { useRecheck } from "./use-recheck.ts";
import { useStatus } from "./use-status.ts";
import styles from "./StatusPage.module.css";

/**
 * Trang `/status` (009): kiểm môi trường, poll, hàng đợi dịch. Tự làm mới 3s; "Kiểm lại" chạy kiểm `gh` + Claude CLI (+ gọi thử
 * LiteLLM khi đang dịch qua API, 072). Đang dùng API: lưới [GitHub | API], [Poll | Hàng đợi], [Claude CLI | Cập nhật đẩy];
 * đang dùng Claude CLI: giữ DOM của 009.
 */
export function StatusPage() {
  const { value, retry } = useStatus();
  const recheck = useRecheck();
  const data = value.state === "ok" ? value.data : null;
  const checking = recheck.pending || data?.environment.state === "checking";
  const now = new Date();

  const topbar = (
    <>
      <TopbarTitle>Tình trạng</TopbarTitle>
      {data !== null ? (
        <TopbarActions>
          <span role="status" className={`${styles.checking} t-meta`}>
            {checking ? "Đang kiểm…" : ""}
          </span>
          <Button data-testid="status-recheck" disabled={recheck.pending} aria-busy={recheck.pending ? "true" : undefined} onClick={recheck.send}>
            Kiểm lại
          </Button>
        </TopbarActions>
      ) : null}
    </>
  );

  return (
    <PageLayout topbar={topbar} data-testid="status-page">
      {value.state === "loading" ? <Loading /> : null}
      {value.state === "error" || value.state === "not_found" ? (
        <Notice variant="error" role="alert" title="Không tải được tình trạng" testId="status-load-error" actions={<Button variant="primary" onClick={retry}>Thử lại</Button>}>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
        </Notice>
      ) : null}
      {data !== null ? (
        <div className={styles.body}>
          {recheck.failed ? (
            <Notice variant="error" role="alert" title="Không gửi được yêu cầu kiểm lại" testId="status-recheck-error">
              <p>App không phản hồi. Kết quả bên dưới là của lần kiểm trước; kiểm tra app còn đang chạy rồi bấm “Kiểm lại”.</p>
            </Notice>
          ) : null}
          {value.state === "ok" && value.refreshError ? (
            <p>
              <StatusBadge tone="failed" role="status" data-testid="status-refresh-error">
                Không cập nhật được, đang thử lại…
              </StatusBadge>
            </p>
          ) : null}
          {data.backup !== null ? <BackupProblem backup={data.backup} now={now} /> : null}
          <ProviderLine environment={data.environment} />
          <Blocks data={data} now={now} />
          {data.logFile !== null ? (
            <p className="t-meta" data-testid="status-log-file">
              File log: <code>{data.logFile}</code>
            </p>
          ) : null}
          <BuildLine build={data.build} />
        </div>
      ) : null}
    </PageLayout>
  );
}

/** Ba hàng khối. Lần gọi model cuối lỗi hoặc có job lỗi thì hàng Poll / Hàng đợi đứng trước trong DOM (191 A10). */
function Blocks({ data, now }: { readonly data: StatusDto; readonly now: Date }) {
  const api = showAiApi(data.environment);
  const engines = (
    <div key="engines" className={styles.grid}>
      <GithubBlock environment={data.environment} now={now} />
      {api ? <AiApiBlock environment={data.environment} now={now} /> : <ClaudeBlock environment={data.environment} now={now} />}
    </div>
  );
  const work = (
    <div key="work" className={styles.grid}>
      <PollBlock poll={data.poll} environment={data.environment} now={now} />
      <QueueBlock queue={data.queue} lastEngineRun={data.lastEngineRun} now={now} />
    </div>
  );
  const failing = data.queue.failed > 0 || (data.lastEngineRun !== null && data.lastEngineRun.outcome !== "ok");
  return (
    <>
      {failing ? [work, engines] : [engines, work]}
      <div className={styles.grid}>
        {api ? <ClaudeBlock environment={data.environment} now={now} /> : null}
        <PushBlock push={data.push} />
      </div>
    </>
  );
}

/** Chỉ báo cách gọi model đang chọn (072, `status-ai-provider`), luôn hiện, link tới trang Cài đặt AI. */
function ProviderLine({ environment }: { readonly environment: EnvironmentDto }) {
  return (
    <p className={`${styles.providerLine} t-meta`} data-testid="status-ai-provider" data-value={environment.aiProvider}>
      <span className={styles.providerLabel}>{AI_PROVIDER_LINE_LABEL}</span> <span className="t-body-strong">{aiProviderName(environment.aiProvider)}</span>{" "}
      <span className={styles.sep} aria-hidden="true">
        ·
      </span>{" "}
      <Link to="/admin/ai-settings" data-testid="status-ai-provider-link">
        {AI_SETTINGS_LINK}
      </Link>
    </p>
  );
}

function BuildLine({ build }: { readonly build: StatusDto["build"] }) {
  const label = buildLabel(build);
  return (
    <p className="t-meta">
      Phiên bản: <span data-testid="status-build-version">{label.version}</span>
      {label.commit !== null ? (
        <>
          {" "}
          (commit <code data-testid="status-build-commit">{label.commit}</code>)
        </>
      ) : null}
    </p>
  );
}

function Loading() {
  return (
    <div className={styles.loading} data-testid="status-loading" aria-busy="true">
      <p className="t-meta">Đang tải tình trạng…</p>
      <div className={styles.grid} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={styles.skeleton} />
        ))}
      </div>
    </div>
  );
}
