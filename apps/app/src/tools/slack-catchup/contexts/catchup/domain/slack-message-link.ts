/**
 * Link tới tin gốc (172, lệnh chấm thử; 177 dùng lại). Thuần. Code dựng link từ địa chỉ workspace đã khớp domain được phép, mã channel
 * và `ts` của tin; không bao giờ lấy link do AI viết. Dạng `https://<workspace>.slack.com/archives/<channel>/p<ts bỏ dấu chấm>`, trả lời
 * trong thread thêm `?thread_ts=<ts tin gốc>&cid=<channel>`. Dạng này lấy theo link Slack thường thấy, chưa đối chiếu tài liệu gốc:
 * user kiểm khi chấm 172.
 */
const CHANNEL_ID = /^[CG][A-Z0-9]{2,20}$/;
const SLACK_TS = /^\d{1,12}\.\d{1,9}$/;

/** Giờ gửi tin (ISO UTC) từ `ts`: phần trước dấu chấm là giây epoch. Sai dạng → `null`. */
export function slackMessageTime(ts: string): string | null {
  return SLACK_TS.test(ts) ? new Date(Number(ts.slice(0, ts.indexOf("."))) * 1_000).toISOString() : null;
}

/** `workspaceUrl` phải là `https://<tên>.slack.com/…` hoặc (bổ sung 2026-12-24) `https://<tên>.enterprise.slack.com/…`; sai dạng (kể cả mã channel, `ts`) → `null`. */
export function slackMessageLink(workspaceUrl: string, channelId: string, ts: string, threadTs: string | null): string | null {
  let url: URL;
  try {
    url = new URL(workspaceUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !/^[a-z0-9][a-z0-9-]*(?:\.enterprise)?\.slack\.com$/.test(url.hostname) || url.port !== "") return null;
  if (!CHANNEL_ID.test(channelId) || !SLACK_TS.test(ts) || (threadTs !== null && !SLACK_TS.test(threadTs))) return null;
  const base = `https://${url.hostname}/archives/${channelId}/p${ts.replace(".", "")}`;
  return threadTs !== null && threadTs !== ts ? `${base}?thread_ts=${threadTs}&cid=${channelId}` : base;
}
