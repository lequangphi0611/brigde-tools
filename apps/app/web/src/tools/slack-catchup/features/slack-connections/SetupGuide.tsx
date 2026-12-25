import { useRef, type RefObject } from "react";
import { useCopy } from "../../../../shared/lib/use-copy.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { SLACK_APP_MANIFEST } from "./slack-app-manifest.ts";
import { copy } from "./slack-connections-copy.ts";
import styles from "./SlackConnections.module.css";

interface SetupGuideProps {
  /** Phần tạo app mở sẵn (chốt một lần khi danh sách có workspace được tải lần đầu). */
  readonly createOpen: boolean;
  /** Phần thu hồi: nút "Xem cách thu hồi" trên thẻ mở nó. */
  readonly revokeRef: RefObject<HTMLDetailsElement>;
}

const SlackLink = ({ testId }: { readonly testId: string }) => (
  <a className={styles.link} href={copy.guide.slackApps.href} target="_blank" rel="noopener noreferrer" data-testid={testId}>
    {copy.guide.slackApps.text}
  </a>
);

/** Hướng dẫn tạo app Slack từ manifest chỉ đọc, và thu hồi token trên Slack. */
export function SetupGuide({ createOpen, revokeRef }: SetupGuideProps) {
  const g = copy.guide;
  const manifestRef = useRef<HTMLPreElement>(null);
  const clipboard = useCopy(() => manifestRef.current);

  return (
    <div className={styles.block} data-testid="catchup-guide">
      <h2 className={`${styles.heading} t-title-section`}>{copy.guideTitle}</h2>
      <details open={createOpen} data-testid="catchup-guide-create">
        <summary className={`${styles.summary} t-ui`}>{g.createSummary}</summary>
        <div className={`${styles.guideBody} t-meta`}>
          <p>{g.createIntro}</p>
          <ol className={styles.steps}>
            <li>
              {g.openBefore}
              <SlackLink testId="catchup-guide-slack-link" />
              {g.openAfter}
            </li>
            <li>{g.newApp}</li>
            <li>
              {g.paste}
              <pre ref={manifestRef} className={`${styles.manifest} ${clipboard.state === "fallback" ? styles.manifestSelected : ""}`} data-testid="catchup-manifest">
                {SLACK_APP_MANIFEST}
              </pre>
              <div className={styles.actions}>
                <Button onClick={() => void clipboard.copy(SLACK_APP_MANIFEST)} data-testid="catchup-manifest-copy">{g.copyManifest}</Button>
              </div>
              <div role="status">
                {clipboard.state === "copied" ? <p className={styles.ok} data-testid="catchup-manifest-copied">{g.copied}</p> : null}
                {clipboard.state === "fallback" ? <p className={styles.warn} data-testid="catchup-manifest-copy-hint">{g.copyHint}</p> : null}
              </div>
            </li>
            {g.createRest.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>{g.createOutro}</p>
        </div>
      </details>
      <details ref={revokeRef} data-testid="catchup-guide-revoke">
        <summary className={`${styles.summary} t-ui`}>{g.revokeSummary}</summary>
        <div className={`${styles.guideBody} t-meta`}>
          <p>{g.revokeIntro}</p>
          <ol className={styles.steps}>
            <li>
              {g.revokeOpenBefore}
              <SlackLink testId="catchup-guide-revoke-link" />
              {g.revokeOpenAfter}
            </li>
            {g.revokeRest.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>{g.revokeOutro}</p>
        </div>
      </details>
    </div>
  );
}
