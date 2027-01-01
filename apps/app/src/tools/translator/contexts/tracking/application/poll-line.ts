import type { PollReport } from "./poll-report.ts";

/**
 * Dòng log `[poll] …` của một chu kỳ của một project. Chỉ mã và số đếm: không owner, số project GitHub, hostname,
 * node id, tên field/Status, title hay nội dung (005b AC-27). 013a: `project=<seq>` (số hiệu do app cấp) ngay sau
 * trạng thái; bỏ `seq` thì không in (chỉ dùng khi vòng ném lỗi lạ, chưa biết project nào). 054a: `subPages=<n>` sau `pages=`
 * (số lần gọi thêm để phân trang danh sách sub-issue; 0 khi không cha nào > 50 con).
 */
export function formatPollLine(report: PollReport, seq?: number): string {
  const tag = seq === undefined ? "" : ` project=${seq}`;
  // 120a (D-9): chu kỳ bỏ qua vì project đã gỡ/bỏ trong lúc chờ GitHub; 018: hoặc vừa bị tạm dừng quét.
  if (report.status === "SKIP") return `[poll] SKIP${tag} reason=${report.reason}`;
  if (report.status === "FAIL") {
    const { cause } = report;
    const parts = [`[poll] FAIL${tag}`];
    if (cause.type === "github") parts.push(`github:${cause.reason}`);
    else if (cause.type === "storage") parts.push(cause.sqliteCode !== undefined ? `storage sqlite=${cause.sqliteCode}` : "storage");
    else parts.push("internal");
    if (cause.type === "github" && report.ms !== undefined) parts.push(`ms=${report.ms}`);
    return parts.join(" ");
  }
  const s = report.stats;
  const skipped = `skipped=pr:${s.skipped.pullRequest},draft:${s.skipped.draftIssue},noaccess:${s.skipped.inaccessible}`;
  const fields =
    report.status === "BASELINE"
      ? [`issues=${s.issues}`, `closed=${s.closed}`, skipped, `pages=${s.pages}`, `subPages=${s.subIssuePages}`]
      : [
          `issues=${s.issues}`,
          `closed=${s.closed}`,
          `details=${s.details}`,
          `missing=${s.missing}`,
          `new=${s.newIssues}`,
          `newComments=${s.newComments}`,
          `edited=${s.edited}`,
          `closedChanged=${s.closedChanged}`,
          `failed=${s.failed}`,
          `pages=${s.pages}`,
          `subPages=${s.subIssuePages}`,
        ];
  if (report.catchUp) fields.push("catchUp=1");
  if (report.warn) fields.push(`warn=${report.warn}`);
  fields.push(`ms=${report.ms}`);
  return `[poll] ${report.status}${tag} ${fields.join(" ")}`;
}

/** Dòng in một lần khi chưa có project (022): không owner, số project, hostname. */
export function formatPollIdleLine(): string {
  return "[poll] IDLE no_project";
}
