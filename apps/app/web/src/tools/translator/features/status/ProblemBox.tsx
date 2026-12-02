import { RichText } from "./RichText.tsx";
import type { ProblemText } from "./status-labels.ts";
import styles from "./ProblemBox.module.css";

type DataAttributes = { readonly [K in `data-${string}`]?: string };

interface ProblemBoxProps {
  readonly problem: ProblemText;
  readonly tone: "failed" | "warning";
  readonly messageTestId: string;
  readonly messageData?: DataAttributes;
  readonly hintTestId: string;
}

/** Hộp lỗi: câu lỗi, gợi ý, lệnh chép được (`pre`, `user-select: all`). */
export function ProblemBox({ problem, tone, messageTestId, messageData, hintTestId }: ProblemBoxProps) {
  return (
    <div className={`${styles.box} ${tone === "warning" ? styles.warning : styles.failed}`}>
      <p className={`${styles.sentence} t-body-strong`} data-testid={messageTestId} {...messageData}>
        <RichText text={problem.sentence} />
      </p>
      <div className={styles.hint} data-testid={hintTestId}>
        {problem.hint.text !== null ? (
          <p className="t-meta">
            <RichText text={problem.hint.text} />
          </p>
        ) : null}
        {problem.hint.command !== null ? <pre className={styles.command}>{problem.hint.command}</pre> : null}
      </div>
    </div>
  );
}
