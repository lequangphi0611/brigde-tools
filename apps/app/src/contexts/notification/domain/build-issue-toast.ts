import type { Toast } from "../../../tools/translator/shared/ports/notifier.port.ts";

export const TOAST_TITLE_MAX = 200;
export const TOAST_PROJECT_MAX = 100;

export interface IssueToastInput {
  readonly issueId: string;
  readonly titleVi: string;
  readonly projectTitle: string | null;
  /** `http://localhost:<port>`. */
  readonly baseUrl: string;
}

const oneLine = (text: string) => text.replace(/\s*[\r\n\u2028\u2029]+\s*/g, " ").trim();

function clip(text: string, max: number): string {
  const points = Array.from(text);
  return points.length > max ? `${points.slice(0, max).join("")}…` : text;
}

/** Dựng toast "issue mới": title Việt, dòng 2 `Issue mới · <tên project>`, bấm mở trang issue. */
export function buildIssueToast(input: IssueToastInput): Toast {
  const project = oneLine(input.projectTitle ?? "");
  return {
    title: clip(oneLine(input.titleVi), TOAST_TITLE_MAX),
    body: project === "" ? "Issue mới" : `Issue mới · ${clip(project, TOAST_PROJECT_MAX)}`,
    openUrl: `${input.baseUrl}/issues/${encodeURIComponent(input.issueId)}`,
  };
}
