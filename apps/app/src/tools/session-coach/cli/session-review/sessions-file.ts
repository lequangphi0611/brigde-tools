import { duration } from "../../shared/dossier/duration.ts";
import type { PreparedDossiers } from "../../contexts/session-reading/application/prepare-dossiers.ts";
import type { ReviewReason } from "../../shared/timeline/session-timeline.ts";
import { COMMAND, REFUSED } from "./review-text.ts";

/** Danh sách session trên máy admin (203 AC-4): để chọn một session mình nhớ rõ, và để thấy vì sao session khác không soi được. */
const MAX_ROWS = 60;
const MAX_CULPRITS = 15;
/** `/home/ten/viec/du-an/thu-muc`: đủ để biết là dự án nào, đủ ngắn để các file cùng chỗ gom lại. */
const SHOWN_DEPTH = 6;

export const codeOf = (session: string): string => session.slice(0, 8);
export const localTime = (iso: string): string => new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Tên thư mục cuối: admin nhận ra ngay, và ngắn. */
export const projectName = (folder: string | null): string => folder?.split(/[\\/]/).filter((x) => x !== "").at(-1) ?? "không rõ dự án";

const WHY: Readonly<Record<ReviewReason["code"], string>> = { command_wait: "chờ lệnh lâu", agent_wait: "chờ agent lâu", red_loop: "đỏ nhiều lần", slow_to_pull_request: "tới PR lâu hơn thường lệ" };

export interface ListedSource {
  readonly name: string;
  readonly prepared: PreparedDossiers;
}

export function sessionsPage(sources: readonly ListedSource[], done: ReadonlySet<string>): string {
  const out = ["# Session đọc được", "", `Muốn soi session nào thì chạy: ${COMMAND} --session <mã>. File này có tên dự án của bạn, đừng gửi đi.`, ""];
  for (const { name, prepared } of sources) {
    const open = prepared.sessions.filter((s) => s.refusal === null);
    const reasons = new Map(prepared.candidates.map((c) => [c.session, c.reasons]));
    out.push(`## ${name}: soi được ${open.length}`, "");
    for (const s of open.slice(0, MAX_ROWS)) {
      const t = s.timeline;
      const why = [...new Set((reasons.get(t.session) ?? []).map((r) => WHY[r.code]))];
      if (s.corrections > 0) why.push(`${s.corrections} câu có vẻ là lời sửa hay lời dặn`);
      out.push(`- ${codeOf(t.session)} | ${localTime(t.startedAt)} | ${duration(Date.parse(t.endedAt) - Date.parse(t.startedAt))} | ${projectName(s.folder)}${why.length === 0 ? "" : ` | ${why.join(", ")}`}${done.has(t.session) ? " | đã soi" : ""}`);
    }
    if (open.length > MAX_ROWS) out.push(`- và ${open.length - MAX_ROWS} session cũ hơn`);
    const refused = prepared.sessions.filter((s) => s.refusal !== null);
    if (refused.length > 0) {
      out.push("", `### Không soi được ${refused.length} session`, "");
      const byReason = new Map<string, number>();
      for (const s of refused) byReason.set(REFUSED[s.refusal as keyof typeof REFUSED], (byReason.get(REFUSED[s.refusal as keyof typeof REFUSED]) ?? 0) + 1);
      for (const [reason, n] of [...byReason].sort((a, b) => b[1] - a[1])) out.push(`- ${n} session ${reason}`);
      const culprits = new Map<string, number>();
      for (const s of refused) {
        if (s.culprit === null) continue;
        const folder = s.culprit.split("/").slice(0, SHOWN_DEPTH).join("/");
        culprits.set(folder, (culprits.get(folder) ?? 0) + 1);
      }
      if (culprits.size > 0) {
        out.push("", "Đường dẫn làm các session đó bị loại. Thư mục nào AI cũng được đọc thì thêm vào mục 2 của file cài đặt, rồi chạy lại:", "");
        for (const [path, n] of [...culprits].sort((a, b) => b[1] - a[1]).slice(0, MAX_CULPRITS)) out.push(`- ${n} session: ${path}`);
        if (culprits.size > MAX_CULPRITS) out.push(`- và ${culprits.size - MAX_CULPRITS} đường dẫn khác`);
      }
    }
    out.push("");
  }
  return out.join("\n");
}
