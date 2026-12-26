import type { ExtractedSource } from "../../contexts/session-reading/application/extract-signals.ts";
import type { SourceEnvironment } from "../../contexts/session-reading/domain/session-source.ts";
import type { FrictionPattern, FrictionSignal, ShellErrorDetail, ShellErrorKind, SignalReport } from "../../shared/signals/friction-signal.ts";
import { MIN_CANDIDATES, MIN_SESSIONS, isCandidate, isCountable } from "./signal-line.ts";

export const MAX_SAMPLES = 20;
const SHOWN_SIGNALS = 3;
const SHOWN_GROUPS = 10;

const KIND: Readonly<Record<ShellErrorKind, string>> = {
  env_missing: "thiếu biến môi trường",
  shell_syntax: "sai cú pháp shell",
  command_not_found: "không có chương trình",
  module_not_found: "thiếu gói hoặc module",
  wrong_directory: "chạy sai thư mục",
  port_in_use: "cổng mạng đang bị dùng",
  network: "lỗi mạng hoặc chứng chỉ",
  timeout: "chạy quá giờ",
  permission_denied: "không đủ quyền",
  path_not_found: "không thấy đường dẫn",
  unclassified: "chưa phân loại",
};
const DETAIL: Readonly<Record<ShellErrorDetail, string>> = {
  shell_unset: "shell báo biến chưa đặt",
  program_reported: "chương trình báo thiếu",
  wrong_dialect: "dùng cú pháp của shell khác",
  quoting: "nháy hoặc ngoặc không khớp",
  heredoc: "khối nhập nhiều dòng (heredoc) không đóng",
  other: "lỗi cú pháp khác",
};

/** Mẫu cho user xem tay (201 AC-10): chia đều hai loại, thiếu bên nào lấy bên kia; nhiều session trước. */
export function pickSamples(patterns: readonly FrictionPattern[]): readonly FrictionPattern[] {
  const usable = patterns.filter((p) => isCountable(p) && (p.kind === "shell_error" || p.sessions >= 2));
  const shell = usable.filter((p) => p.kind === "shell_error");
  const prompt = usable.filter((p) => p.kind === "repeated_prompt");
  const half = MAX_SAMPLES / 2;
  const shellCount = Math.min(shell.length, Math.max(half, MAX_SAMPLES - prompt.length));
  return [...shell.slice(0, shellCount), ...prompt.slice(0, MAX_SAMPLES - shellCount)];
}

/** Chữ trong trích đoạn không được thành định dạng Markdown hay thẻ HTML. */
const quoted = (text: string): string => `\`${text.replaceAll("`", "'")}\``;

function describe(p: FrictionPattern): string[] {
  if (p.kind === "repeated_prompt") {
    const texts = [...new Set(p.signals.flatMap((s) => (s.excerpt === null ? [] : [s.excerpt])))].slice(0, 2);
    return ["Prompt lặp", ...(texts.length === 0 ? ["- Nội dung: đã giữ lại vì có thể chứa bí mật; mở lại session để xem"] : texts.map((t) => `- Nội dung: ${quoted(t)}`))];
  }
  const commands = [...new Set(p.signals.map((s) => s.command))].slice(0, 4);
  return [
    `Lỗi shell: ${KIND[p.error]}`,
    ...(p.detail === null ? [] : [`- Chi tiết: ${DETAIL[p.detail]}`]),
    ...(p.subject === null ? [] : [`- Tên: ${quoted(p.subject)}`]),
    `- Lệnh: ${commands.map(quoted).join(", ")} (${p.shell === "bash" ? "Bash" : "PowerShell"})`,
  ];
}

function pointer(s: FrictionSignal | undefined, toolUseIds: ExtractedSource["toolUseIds"]): string {
  if (s === undefined) return "không rõ";
  const id = toolUseIds.get(s);
  return `${s.at === null ? "không rõ giờ" : `${s.at.slice(0, 16).replace("T", " ")} UTC`}, session ${quoted(s.session)}${id === undefined ? "" : `, mã ${quoted(id)}`}`;
}

function sample(p: FrictionPattern, i: number, toolUseIds: ExtractedSource["toolUseIds"]): string {
  const [title = "", ...facts] = describe(p);
  const signals: readonly FrictionSignal[] = p.signals;
  const days = signals.flatMap((s) => (s.at === null ? [] : [s.at.slice(0, 10)])).sort();
  // Mỗi session một lần: ba lần liền nhau trong cùng session không giúp chấm được gì thêm.
  const newest = new Map<string, FrictionSignal>();
  for (const s of signals) if (!newest.has(s.session)) newest.set(s.session, s);
  const perSession = [...newest.values()];
  const where = perSession.slice(0, SHOWN_SIGNALS).map((s) => `  - ${pointer(s, toolUseIds)}`);
  return [
    `### ${i + 1}. ${title}`,
    "",
    ...(isCandidate(p) ? [] : [`- **Chưa đủ lặp** (dưới ${MIN_SESSIONS} session), chỉ để xem bộ lọc có đúng không`]),
    ...facts,
    `- Gặp ${signals.length} lần, ở ${p.sessions} session, ${new Set(signals.map((s) => s.project)).size} dự án${days.length === 0 ? "" : `, từ ${days[0]} đến ${days.at(-1)}`}`,
    "- Mở lại để xem:",
    ...where,
    "- Đánh giá: [ ] đúng là chỗ vướng  [ ] báo nhầm  [ ] không rõ",
    "",
  ].join("\n");
}

const FIND: Readonly<Record<"windows" | "posix", string>> = {
  windows: "Get-ChildItem \"$env:USERPROFILE\\.claude\\projects\" -Recurse -Filter *.jsonl | Select-String -SimpleMatch -List 'MÃ' | Select-Object Path, LineNumber",
  posix: "grep -rl 'MÃ' ~/.claude/projects",
};

/** File mẫu để user xem trên máy mình. Chữ duy nhất lấy từ transcript là trích đoạn đã che. */
export function renderSamples(x: ExtractedSource, environment: SourceEnvironment, days: number): { readonly text: string; readonly count: number } {
  const { patterns } = x.report;
  const picked = pickSamples(patterns);
  const unclassified = patterns.flatMap((p) => (p.kind === "shell_error" && !p.countable ? [p] : [])).slice(0, SHOWN_GROUPS);
  const list = (rows: readonly string[]): string[] => (rows.length === 0 ? ["Không có.", ""] : [...rows, ""]);
  const text = [
    `# Session Coach: ${picked.length} mẫu để xem tay (${environment}, ${days} ngày gần đây)`,
    "",
    `Đọc được ${x.source.sessions} session, từ ${x.source.from ?? "?"} đến ${x.source.to ?? "?"}.${x.source.status === "ok" ? "" : ` **Lần đọc này không trọn (${x.source.status})**, nên thiếu mẫu chưa có nghĩa là không có chỗ vướng.`}`,
    "",
    "**Đừng gửi file này đi.** Bí mật đã được che theo mẫu, nhưng bộ che không bảo đảm tuyệt đối: tên người, tên khách hàng, mật khẩu là một từ thường vẫn có thể còn. Thấy chữ không nên có thì ghi lại là mẫu số mấy.",
    "",
    "## Cách chấm",
    "",
    "1. Với mỗi mẫu, đánh dấu x vào một ô. *Đúng là chỗ vướng*: nó làm bạn hoặc Claude mất công nhiều lần, và sửa cấu hình hay viết sẵn một lệnh thì đỡ.",
    "2. Cần xem lại chuyện gì đã xảy ra thì mở session (`claude --resume <id session>`), hoặc tìm file có mã đó:",
    "",
    "```",
    environment === "windows" ? FIND.windows : FIND.posix,
    "```",
    "",
    "3. Đếm rồi điền bảng, báo lại các con số này:",
    "",
    "| | Đúng | Báo nhầm | Không rõ |",
    "|---|---|---|---|",
    "| Lỗi shell | | | |",
    "| Prompt lặp | | | |",
    "",
    `Mốc tạm để làm tiếp: ít nhất ${MIN_CANDIDATES} mẫu **đúng** mà không có dòng "Chưa đủ lặp". Đây là các mẫu lặp nhiều nhất, nên tỉ lệ đúng ở đây không phải tỉ lệ của mọi lỗi.`,
    "",
    "## Mẫu",
    "",
    ...(picked.length === 0 ? ["Không tìm thấy mẫu nào.", ""] : picked.map((p, i) => sample(p, i, x.toolUseIds))),
    "## Lỗi chưa gọi được tên",
    "",
    "Không tính là mẫu. Nhóm nào lớn thì bộ lọc cần học thêm.",
    "",
    ...list(unclassified.map((p) => `- ${KIND[p.error]}, lệnh ${quoted(p.command ?? "nhiều lệnh")}: ${p.signals.length} lần, ${p.sessions} session; gần nhất: ${pointer(p.signals[0], x.toolUseIds)}`)),
    "## Bộ lọc đã bỏ qua",
    "",
    "Coi là bình thường: test, lint, build đỏ; tìm không thấy; dò file. Thấy lệnh nào không nên bỏ thì ghi lại.",
    "",
    ...list(x.counts.skipped.slice(0, SHOWN_GROUPS).map((s) => `- ${quoted(s.command)}: ${s.count} lần (${s.reason === "probe" ? "dò file" : "lỗi bình thường"})`)),
  ].join("\n");
  return { text, count: picked.length };
}

/** File tín hiệu cho 203 (201 AC-10): theo hợp đồng ADR-0081, chỉ các nhóm từ 2 session. */
export function renderSignals(x: ExtractedSource, environment: SourceEnvironment, days: number): string {
  const report: SignalReport = { ...x.report, patterns: x.report.patterns.filter((p) => p.sessions >= 2) };
  const { status, from, to } = x.source;
  return `${JSON.stringify({ ...report, source: { environment, days, status, from, to } }, null, 1)}\n`;
}
