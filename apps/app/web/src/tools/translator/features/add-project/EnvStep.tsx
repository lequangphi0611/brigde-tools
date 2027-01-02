import type { ReactNode, RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { claudeBadge, claudeProblem, Fact, Facts, githubBadge, githubProblem, ProblemBox, RichText, type BlockBadge } from "../status/index.ts";
import type { EnvRowState } from "./env-gate.ts";
import type { EnvCheck } from "./use-env-check.ts";
import { StepHeading } from "./StepHeading.tsx";
import styles from "./EnvStep.module.css";

interface EnvStepProps {
  readonly titleRef: RefObject<HTMLHeadingElement>;
  readonly check: EnvCheck;
}

const CHECKING: BlockBadge = { tone: "neutral", label: "Đang kiểm…" };

interface RowProps {
  readonly testId: string;
  readonly title: string;
  readonly state: EnvRowState;
  readonly reason?: string;
  readonly badge: BlockBadge;
  readonly children?: ReactNode;
}

function Row({ testId, title, state, reason, badge, children }: RowProps) {
  return (
    <section className={styles.row} data-testid={testId} data-state={state} {...(reason !== undefined ? { "data-reason": reason } : {})} aria-busy={state === "checking" ? "true" : undefined} aria-label={title}>
      <div className={styles.rowHead}>
        <h3 className="t-body-strong">{title}</h3>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </div>
      {children}
    </section>
  );
}

/** Bước Môi trường: kết quả kiểm `gh` + Claude CLI (cùng dữ liệu và copy với `/status`). `gh` lỗi chặn "Tiếp tục" (ở footer), Claude lỗi chỉ cảnh báo. */
export function EnvStep({ titleRef, check }: EnvStepProps) {
  const { env, gate, recheck, loadState } = check;
  const gh = env?.github ?? null;
  const cl = env?.claudeCli ?? null;
  return (
    <div data-testid="wizard-step-env" className={styles.step}>
      <StepHeading titleRef={titleRef}>Kiểm tra môi trường</StepHeading>
      <p className="t-body">
        App dùng <code>gh</code> để đọc board và Claude CLI để dịch. Cần <code>gh</code> chạy được mới đi tiếp được.
      </p>
      {loadState === "loading" ? <p className="t-meta" aria-busy="true">Đang tải tình trạng môi trường…</p> : null}
      {loadState === "error" ? (
        <Notice flush variant="error" role="alert" testId="wizard-env-error" title="Không đọc được tình trạng môi trường" actions={<Button variant="primary" onClick={check.retryLoad}>Thử lại</Button>}>
          <p>App không phản hồi. Kiểm tra app còn đang chạy rồi thử lại.</p>
        </Notice>
      ) : null}
      {env !== null ? (
        <>
          <Row
            testId="wizard-env-github"
            title="GitHub (gh)"
            state={gate.github}
            {...(gh?.status === "fail" ? { reason: gh.reason } : {})}
            badge={gate.busy ? CHECKING : githubBadge(env)}
          >
            {!gate.busy && gh?.status === "fail" ? (
              <ProblemBox problem={githubProblem(gh.reason, env.ghHost)} tone="failed" messageTestId="wizard-env-github-message" messageData={{ "data-reason": gh.reason }} hintTestId="wizard-env-github-hint" />
            ) : null}
            {!gate.busy && gh?.status === "ok" ? (
              <Facts>
                <Fact label="Tài khoản" testId="wizard-env-github-login">{gh.login}</Fact>
                <Fact label="Máy chủ (GH_HOST)" testId="wizard-env-github-host">{env.ghHost}</Fact>
              </Facts>
            ) : null}
          </Row>
          <Row
            testId="wizard-env-claude"
            title="Claude CLI"
            state={gate.claude}
            {...(cl !== null && cl.status !== "ok" ? { reason: cl.status === "config_problem" ? cl.code : cl.reason } : {})}
            badge={gate.busy ? CHECKING : claudeBadge(env)}
          >
            {!gate.busy && cl !== null && cl.status !== "ok" ? (
              <>
                <ProblemBox
                  problem={claudeProblem(cl)}
                  tone="failed"
                  messageTestId="wizard-env-claude-message"
                  messageData={{ "data-code": cl.status === "config_problem" ? cl.code : cl.reason }}
                  hintTestId="wizard-env-claude-hint"
                />
                <Facts>
                  <Fact label="File cấu hình" testId="wizard-env-claude-config-path">{env.claudeCliConfigPath}</Fact>
                </Facts>
              </>
            ) : null}
            {!gate.busy && cl?.status === "ok" ? (
              <Facts>
                <Fact label="Phiên bản" testId="wizard-env-claude-version">{cl.version ?? "không đọc được"}</Fact>
              </Facts>
            ) : null}
          </Row>
        </>
      ) : null}
      <p className="t-meta">
        <RichText text="Máy chủ GitHub lấy từ khoá `ghHost` trong `config.json`; biến môi trường `GH_HOST`, nếu có, được ưu tiên. Muốn đổi máy chủ, sửa ở nơi đang đặt rồi khởi động lại app." />
      </p>
      {gate.claudeWarning ? (
        <Notice flush variant="warning" role="note" testId="wizard-env-claude-warning" title="Có thể tiếp tục">
          <p>Project vẫn được thêm và quét; bản dịch sẽ lỗi tới khi sửa Claude CLI. Sửa xong, dịch lại các job lỗi ở trang Hàng đợi.</p>
        </Notice>
      ) : null}
      {recheck.failed ? (
        <Notice flush variant="error" role="alert" testId="wizard-env-recheck-error" title="Không gửi được yêu cầu kiểm lại">
          <p>App không phản hồi. Kết quả trên là của lần kiểm trước; kiểm tra app còn đang chạy rồi bấm “Kiểm lại”.</p>
        </Notice>
      ) : null}
      <div className={styles.actions}>
        <Button data-testid="wizard-env-recheck" disabled={recheck.pending} aria-busy={recheck.pending ? "true" : undefined} onClick={recheck.send}>
          Kiểm lại
        </Button>
        <span role="status" className={`${styles.checking} t-meta`}>
          {gate.busy ? "Đang kiểm gh và Claude CLI…" : ""}
        </span>
        <Link to="/status" data-testid="onboarding-status-link">Xem chi tiết ở trang Tình trạng</Link>
      </div>
    </div>
  );
}
