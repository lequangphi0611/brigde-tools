import type { JiraIdentity, JiraWorklog, JiraWorklogDelete } from "../../../shared/ports/jira-gateway.port.ts";
import { parseJiraDateTime } from "./jira-datetime.ts";
import { worklogDescriptionOf } from "./jira-worklog.ts";
import { writeFailureOf, type LogLineError } from "./log-batch.ts";
import { isMyWorklog } from "./my-worklogs.ts";

/** Hoàn tác lần tự log (207, ADR-0077 mục 7). Thuần: không I/O, không đồng hồ. */

/** Hoàn tác được trong bao lâu kể từ lúc lần tự log xong. Đúng 7 ngày vẫn được. */
export const AUTO_LOG_UNDO_WINDOW_MS = 7 * 24 * 60 * 60_000;

export function isUndoOpen(finishedAt: string, now: Date): boolean {
  return now.getTime() - Date.parse(finishedAt) <= AUTO_LOG_UNDO_WINDOW_MS;
}

/** Giá trị tool đã gửi lên Jira (204: `started` theo lần chuyển ngày gần nhất trong tool). */
export interface SentWorklog {
  readonly started: string;
  readonly timeSpentSeconds: number;
  readonly comment: string;
}

const squeezed = (text: string | null): string => (worklogDescriptionOf(text) ?? "").replace(/\s+/gu, " ");

/**
 * Worklog Jira đang có vẫn đúng như tool đã ghi: của chính người này, cùng thời điểm bắt đầu, số giờ, mô tả (khoảng trắng không tính), không giới hạn
 * người xem, và mô tả không có thứ mà bản chữ thuần không cho thấy (ảnh, thẻ link, định dạng). Khác bất kỳ điều nào nghĩa là có người đã sửa trên Jira, hoặc Jira đã ghi lệch ngay từ đầu: tool không được xoá.
 */
export function isAsLogged(sent: SentWorklog, now: { readonly worklog: JiraWorklog; readonly restricted: boolean; readonly richComment: boolean }, me: Pick<JiraIdentity, "key" | "name">): boolean {
  const { worklog, restricted, richComment } = now;
  return (
    !restricted &&
    !richComment &&
    isMyWorklog(worklog, { jiraKey: me.key, jiraName: me.name }) &&
    worklog.startedAt === parseJiraDateTime(sent.started) &&
    worklog.timeSpentSeconds === sent.timeSpentSeconds &&
    squeezed(worklog.comment) === squeezed(sent.comment)
  );
}

/** Dòng nháp trả về vẫn là đúng phần giờ của worklog đó: chưa bị AI hay người dùng gộp, tách, đổi ticket hay số giờ. */
export function isSameWork(entry: { readonly logTicket: string | null; readonly durationMinutes: number | null }, sent: { readonly issueKey: string; readonly timeSpentSeconds: number }): boolean {
  return entry.logTicket === sent.issueKey && entry.durationMinutes === Math.round(sent.timeSpentSeconds / 60);
}

/**
 * Một lần xoá không trả về "đã xoá" (207). Khác lần ghi: đoán nhầm "chưa xoá" thì dòng rời nháp trong khi worklog cũng đã mất, tức là mất giờ công. Vì vậy
 * chỉ `not_sent` (request chưa tới Jira, hoặc Jira từ chối đăng nhập) là chắc ngay; còn lại phải đọc lại. `refused`: Jira đã trả lời là không xoá, đọc lại
 * còn thấy thì tin được. `unclear`: lệnh có thể còn đang chạy bên Jira, đọc lại còn thấy cũng chưa chắc.
 */
export function deleteFailureOf(result: Exclude<JiraWorklogDelete, { readonly kind: "deleted" }>): {
  readonly certainty: "not_sent" | "refused" | "unclear";
  readonly stop: ReturnType<typeof writeFailureOf>["stop"];
  readonly error: LogLineError;
} {
  const { status, stop, error } = writeFailureOf(result);
  const notSent = result.kind === "unauthorized" || (result.kind === "unreachable" && (result.reason === "dns" || result.reason === "refused"));
  const mayStillRun = status === "uncertain" || result.kind === "unreachable" || (result.kind === "http" && result.status === 408);
  return { certainty: notSent ? "not_sent" : mayStillRun ? "unclear" : "refused", stop, error };
}
