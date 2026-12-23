import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { RichText } from "./RichText.tsx";
import { AI_SETTINGS_LINK, type ProblemText } from "./status-labels.ts";
import styles from "./ProblemBox.module.css";

type DataAttributes = { readonly [K in `data-${string}`]?: string };

interface ProblemBoxProps {
  readonly problem: ProblemText;
  readonly tone: "failed" | "warning";
  readonly messageTestId: string;
  readonly messageData?: DataAttributes;
  readonly hintTestId: string;
  /** Dòng cuối tuỳ chọn, ngang hàng với câu lỗi và gợi ý (156). */
  readonly children?: ReactNode;
}

/**
 * Hộp lỗi: câu lỗi, gợi ý (câu, dòng link "Mở Cài đặt AI" (072), câu dẫn lệnh (072), lệnh chép được: `pre`,
 * `user-select: all`).
 */
export function ProblemBox({ problem, tone, messageTestId, messageData, hintTestId, children }: ProblemBoxProps) {
  const { hint } = problem;
  return (
    <div className={`${styles.box} ${tone === "warning" ? styles.warning : styles.failed}`}>
      <p className={`${styles.sentence} t-body-strong`} data-testid={messageTestId} {...messageData}>
        <RichText text={problem.sentence} />
      </p>
      <div className={styles.hint} data-testid={hintTestId}>
        {hint.text !== null ? (
          <p className="t-meta">
            <RichText text={hint.text} />
          </p>
        ) : null}
        {hint.settingsLink === true ? (
          <p className="t-meta">
            <Link to="/admin/ai-settings">{AI_SETTINGS_LINK}</Link>
          </p>
        ) : null}
        {hint.commandLead !== undefined ? (
          <p className="t-meta">
            <RichText text={hint.commandLead} />
          </p>
        ) : null}
        {hint.command !== null ? <pre className={styles.command}>{hint.command}</pre> : null}
      </div>
      {children}
    </div>
  );
}
