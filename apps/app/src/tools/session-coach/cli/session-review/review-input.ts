import { DEFAULT_DAYS, DEFAULT_MAX_MINUTES } from "../session-scan/session-scan-input.ts";

export const USAGE = `Cách dùng (chạy trong thư mục mã nguồn đã pnpm install):
  pnpm -s session-review                    tool tự chọn một session, ghi nội dung sắp gửi ra file rồi DỪNG, chưa gửi gì
  pnpm -s session-review --send <mã>        gửi đúng file bạn vừa đọc cho AI của app, rồi ghi phát hiện ra file
  pnpm -s session-review --session <mã>     như dòng đầu nhưng cho session bạn chọn; mã nằm trong review-sessions.md

  Lần đầu, dòng đầu tiên tìm thư mục session trên máy và ghi file cài đặt để bạn đánh dấu dự án được phép. Mặc định không dự án nào.
  Mọi file nằm ở .session-coach trong thư mục người dùng. Màn hình không in tên dự án, đường dẫn hay lời bạn gõ, nên dán lại được.

  --setup             tìm lại nguồn và dự án mới; giữ nguyên dấu và từ bạn đã khai
  --new-ai            dùng cùng --send: đồng ý gửi tới AI mới, khi AI của app đã đổi so với lần gửi trước
  --delete            xoá hồ sơ, phát hiện và danh sách session; giữ file cài đặt và sổ ghi các lần gửi
  --days <n>          chỉ xem n ngày gần đây (mặc định ${DEFAULT_DAYS})
  --max-minutes <n>   trần thời gian đọc (mặc định ${DEFAULT_MAX_MINUTES})
  --data-dir <thư mục> thư mục dữ liệu của app, khi không nằm ở chỗ mặc định
`;

export type SessionReviewArgs =
  | { readonly kind: "help" | "usage" | "delete" }
  | { readonly kind: "setup"; readonly days: number }
  | { readonly kind: "prepare"; readonly session: string | null; readonly days: number; readonly maxMinutes: number; readonly dataDir: string | null }
  | { readonly kind: "send"; readonly code: string | null; readonly newAi: boolean; readonly dataDir: string | null };

const intIn = (v: string | undefined, min: number, max: number): number | null => (v !== undefined && /^\d{1,6}$/.test(v) && Number(v) >= min && Number(v) <= max ? Number(v) : null);
/** Tám ký tự đầu của id session là đủ; dán cả id cũng được. */
const codeIn = (v: string | undefined): string | null => (v !== undefined && /^[0-9a-f]{8}(?:-[0-9a-f-]{0,27})?$/i.test(v) ? v.toLowerCase().slice(0, 8) : null);

export function parseSessionReviewArgv(argv: readonly string[]): SessionReviewArgs {
  const args = argv.filter((a) => a !== "--");
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) return { kind: "help" };
  if (args.length === 1 && args[0] === "--delete") return { kind: "delete" };
  const seen = new Set<string>();
  let session: string | null = null;
  let code: string | null = null;
  let dataDir: string | null = null;
  let [days, maxMinutes] = [DEFAULT_DAYS, DEFAULT_MAX_MINUTES];
  for (let i = 0; i < args.length; i++) {
    const flag = args[i] as string;
    if (seen.has(flag)) return { kind: "usage" };
    seen.add(flag);
    const next = args[i + 1];
    if (flag === "--setup" || flag === "--new-ai") continue;
    if (flag === "--send") {
      // Mã bỏ trống được khi chỉ có một hồ sơ đang chờ.
      if (next === undefined || next.startsWith("--")) continue;
      if ((code = codeIn(next)) === null) return { kind: "usage" };
    } else if (flag === "--session") {
      if ((session = codeIn(next)) === null) return { kind: "usage" };
    } else if (flag === "--days" || flag === "--max-minutes") {
      const n = intIn(next, 1, flag === "--days" ? 3650 : 120);
      if (n === null) return { kind: "usage" };
      if (flag === "--days") days = n;
      else maxMinutes = n;
    } else if (flag === "--data-dir") {
      if (next === undefined || next.startsWith("--")) return { kind: "usage" };
      dataDir = next;
    } else return { kind: "usage" };
    i++;
  }
  const only = (...allowed: readonly string[]): boolean => [...seen].every((f) => allowed.includes(f));
  if (seen.has("--send")) return only("--send", "--new-ai", "--data-dir") ? { kind: "send", code, newAi: seen.has("--new-ai"), dataDir } : { kind: "usage" };
  if (seen.has("--setup")) return only("--setup", "--days") ? { kind: "setup", days } : { kind: "usage" };
  return only("--session", "--days", "--max-minutes", "--data-dir") ? { kind: "prepare", session, days, maxMinutes, dataDir } : { kind: "usage" };
}
