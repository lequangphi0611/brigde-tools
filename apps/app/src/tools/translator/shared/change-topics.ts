import type { ChangeTopic } from "../../../../shared/ports/change-signals.port.ts";

/**
 * Chủ đề thay đổi của tool translator (052, D-2). Chỉ là tên; người nhận khai ở composition root.
 * Web ánh xạ chủ đề → query key tải lại (`shared/api/change-feed`).
 */
export const TRANSLATOR_TOPICS = {
  issues: "translator.issues",
  projects: "translator.projects",
  unread: "translator.unread",
  queue: "translator.queue",
  status: "translator.status",
} as const satisfies Record<string, ChangeTopic>;

/** Nguồn tín hiệu (D-3). */
export const SIGNAL_ISSUE_AND_QUEUE: readonly ChangeTopic[] = [TRANSLATOR_TOPICS.issues, TRANSLATOR_TOPICS.queue];
export const SIGNAL_TRANSLATION_READY: readonly ChangeTopic[] = [TRANSLATOR_TOPICS.issues, TRANSLATOR_TOPICS.unread, TRANSLATOR_TOPICS.queue, TRANSLATOR_TOPICS.status];
export const SIGNAL_JOB_CHANGED: readonly ChangeTopic[] = [TRANSLATOR_TOPICS.issues, TRANSLATOR_TOPICS.queue, TRANSLATOR_TOPICS.status];
export const SIGNAL_POLL_ROUND: readonly ChangeTopic[] = [TRANSLATOR_TOPICS.issues, TRANSLATOR_TOPICS.projects, TRANSLATOR_TOPICS.queue, TRANSLATOR_TOPICS.status];
export const SIGNAL_ENVIRONMENT_CHECKED: readonly ChangeTopic[] = [TRANSLATOR_TOPICS.status];
