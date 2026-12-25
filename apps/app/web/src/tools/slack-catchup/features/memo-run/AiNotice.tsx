import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { aiCopy } from "./memo-run-copy.ts";
import { aiNoticeView } from "./memo-run-logic.ts";
import styles from "./MemoRun.module.css";

interface AiNoticeProps {
  readonly reason: string;
  readonly isAdmin: boolean;
  /** Một lần tạo vừa bị từ chối vì AI: focus về đây, đúng một lần. */
  readonly focusRequested: boolean;
  readonly onFocused: () => void;
}

const ROUTES = { ai_key: "/account/ai-key", ai_settings: "/admin/ai-settings", slack_settings: "/slack-catchup/admin" } as const;

/** Nói ngay đầu trang AI của người xem còn thiếu gì (AC-14). */
export function AiNotice({ reason, isAdmin, focusRequested, onFocused }: AiNoticeProps) {
  const view = aiNoticeView(reason, isAdmin);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusRequested) return;
    ref.current?.scrollIntoView({ block: "nearest" });
    (ref.current?.querySelector<HTMLElement>("a") ?? ref.current)?.focus();
    onFocused();
  }, [focusRequested, onFocused]);
  return (
    <div ref={ref} tabIndex={-1}>
      <Notice
        variant="warning"
        role="alert"
        flush
        testId="catchup-ai-unavailable"
        data-reason={reason}
        title={view.title}
        actions={
          view.link !== null ? (
            <Link to={ROUTES[view.link]} className={`${styles.link} t-ui`} data-testid="catchup-ai-link">
              {aiCopy.links[view.link]}
            </Link>
          ) : undefined
        }
      >
        <p>{view.message}</p>
        <p>{aiCopy.stillCheck}</p>
      </Notice>
    </div>
  );
}
