import type { ExtractedSource } from "../../contexts/session-reading/application/extract-signals.ts";
import type { UnknownGroup } from "../../contexts/session-reading/domain/signal-collector.ts";
import type { SourceEnvironment } from "../../contexts/session-reading/domain/session-source.ts";
import type { FrictionPattern, FrictionSignal, RefusedCallPattern, RefusedDetail, ShellErrorDetail, ShellErrorKind, SignalReport } from "../../shared/signals/friction-signal.ts";
import { MIN_CANDIDATES, MIN_SESSIONS, isCountable, isRepeated } from "./signal-line.ts";

export const MAX_SAMPLES = 20;
export const MAX_REFUSED = 10;
const SHOWN_UNKNOWN = 25;
const SHOWN_HOOK_LINES = 15;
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
  git_state: "git từ chối vì trạng thái repo",
  bad_usage: "gõ sai cờ, tham số hoặc lệnh con",
  http_error: "máy chủ trả lỗi HTTP",
  script_error: "script viết tại chỗ bị lỗi",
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

const REFUSED_DETAIL: Readonly<Record<RefusedDetail, string>> = {
  missing: "thiếu tham số",
  unexpected: "có tham số lạ",
  wrong_type: "tham số sai kiểu",
  rejected: "tool không nhận nội dung lệnh",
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

/** Lệnh bị từ chối đứng riêng, không chiếm chỗ của 20 mẫu quyết định G1. */
export function pickRefused(patterns: readonly FrictionPattern[]): readonly RefusedCallPattern[] {
  return patterns.filter((p): p is RefusedCallPattern => p.kind === "refused_call" && p.countable).slice(0, MAX_REFUSED);
}

/** Chữ trong trích đoạn không được thành định dạng Markdown hay thẻ HTML. */
const quoted = (text: string): string => `\`${text.replaceAll("`", "'")}\``;

const WITHHELD_NOTE = "đã giữ lại vì có thể chứa bí mật; mở lại session để xem";
const shellLabel = (p: { readonly shell: string }): string => (p.shell === "bash" ? "Bash" : "PowerShell");
const commandList = (signals: ReadonlyArray<{ readonly command: string }>): string => [...new Set(signals.map((s) => s.command))].slice(0, 4).map(quoted).join(", ");

const REFUSED_TITLE: Readonly<Record<RefusedCallPattern["by"], string>> = { hook: "Hook chặn lệnh", permission: "Lệnh cần duyệt hoặc bị từ chối quyền", invalid_input: "Claude gọi tool sai tham số" };

function describeRefused(p: RefusedCallPattern, refusalTexts: ExtractedSource["refusalTexts"]): string[] {
  const texts = (refusalTexts.get(p.id) ?? []).slice(0, 2);
  return [
    REFUSED_TITLE[p.by],
    ...(p.by !== "hook" ? [] : texts.length === 0 ? [`- Câu của hook: ${WITHHELD_NOTE}`] : texts.map((t) => `- Câu của hook: ${quoted(t)}`)),
    ...(p.detail === null ? [] : [`- Chi tiết: ${REFUSED_DETAIL[p.detail]}`]),
    `- Lệnh: ${commandList(p.signals)} (${shellLabel(p)})`,
  ];
}

function describe(p: FrictionPattern, refusalTexts: ExtractedSource["refusalTexts"]): string[] {
  if (p.kind === "refused_call") return describeRefused(p, refusalTexts);
  if (p.kind === "repeated_prompt") {
    const texts = [...new Set(p.signals.flatMap((s) => (s.excerpt === null ? [] : [s.excerpt])))].slice(0, 2);
    return ["Prompt lặp", ...(texts.length === 0 ? [`- Nội dung: ${WITHHELD_NOTE}`] : texts.map((t) => `- Nội dung: ${quoted(t)}`))];
  }
  return [
    `Lỗi shell: ${KIND[p.error]}`,
    ...(p.detail === null ? [] : [`- Chi tiết: ${DETAIL[p.detail]}`]),
    ...(p.subject === null ? [] : [`- Tên: ${quoted(p.subject)}`]),
    `- Lệnh: ${commandList(p.signals)} (${shellLabel(p)})`,
  ];
}

function pointer(s: FrictionSignal | undefined, toolUseIds: ExtractedSource["toolUseIds"]): string {
  if (s === undefined) return "không rõ";
  const id = toolUseIds.get(s);
  return `${s.at === null ? "không rõ giờ" : `${s.at.slice(0, 16).replace("T", " ")} UTC`}, session ${quoted(s.session)}${id === undefined ? "" : `, mã ${quoted(id)}`}`;
}

function sample(p: FrictionPattern, number: string, { toolUseIds, refusalTexts }: ExtractedSource): string {
  const [title = "", ...facts] = describe(p, refusalTexts);
  const signals: readonly FrictionSignal[] = p.signals;
  const days = signals.flatMap((s) => (s.at === null ? [] : [s.at.slice(0, 10)])).sort();
  // Mỗi session một lần: ba lần liền nhau trong cùng session không giúp chấm được gì thêm.
  const newest = new Map<string, FrictionSignal>();
  for (const s of signals) if (!newest.has(s.session)) newest.set(s.session, s);
  const perSession = [...newest.values()];
  const where = perSession.slice(0, SHOWN_SIGNALS).map((s) => `  - ${pointer(s, toolUseIds)}`);
  return [
    `### ${number}. ${title}`,
    "",
    ...(isRepeated(p) ? [] : [`- **Chưa đủ lặp** (dưới ${MIN_SESSIONS} session), chỉ để xem bộ lọc có đúng không`]),
    ...facts,
    `- Gặp ${signals.length} lần, ở ${p.sessions} session, ${new Set(signals.map((s) => s.project)).size} dự án${days.length === 0 ? "" : `, từ ${days[0]} đến ${days.at(-1)}`}`,
    "- Mở lại để xem:",
    ...where,
    "- Đánh giá: [ ] đúng là chỗ vướng  [ ] báo nhầm  [ ] không rõ",
    "",
  ].join("\n");
}

const top = (codes: UnknownGroup["commands"]): string => codes.slice(0, 3).map((c) => `${quoted(c.code)} ${c.count} lần`).join(", ");

function unknownRow(g: UnknownGroup, toolUseIds: ExtractedSource["toolUseIds"]): string {
  const text = g.text === "silent" ? "*lệnh không in gì*" : g.text === "withheld" ? `*${WITHHELD_NOTE}*` : quoted(g.text);
  return `- ${g.count} lần, ${g.sessions} session: ${text}. Lệnh ${top(g.commands)}${g.exitCodes.length === 0 ? "" : `; mã thoát ${top(g.exitCodes)}`}; gần nhất: ${pointer(g.latest, toolUseIds)}`;
}

/** Kết quả từ hook chưa biết là chặn thật hay chạy hộ: chỉ người dùng biết câu nào nghĩa là gì. */
function hookSection(x: ExtractedSource): string[] {
  const rows = x.unknown.filter((g) => g.from === "hook").slice(0, SHOWN_HOOK_LINES);
  if (rows.length === 0) return [];
  const { rules, unsorted, unclear } = x.counts.hooks;
  return [
    "## Kết quả từ hook, chưa biết là gì",
    "",
    rules === 0
      ? `${unsorted} kết quả do hook trả về. Có thể hook chặn lệnh, cũng có thể hook đã chạy lệnh thay cho Claude rồi báo kết quả. Có loại sau thì chép câu đánh dấu, từ báo đạt và từ báo hỏng của nó vào \`.session-coach/hook-runs.json\` rồi chạy lại; mẫu ở \`pnpm -s session-scan --help\`.`
      : `${unclear} kết quả có câu đánh dấu nhưng không thấy từ báo đạt hay báo hỏng trên cùng dòng. Thêm từ còn thiếu vào \`.session-coach/hook-runs.json\` rồi chạy lại.`,
    "",
    ...rows.map((g) => unknownRow(g, x.toolUseIds)),
    "",
  ];
}

const FIND: Readonly<Record<"windows" | "posix", string>> = {
  windows: "Get-ChildItem \"$env:USERPROFILE\\.claude\\projects\" -Recurse -Filter *.jsonl | Select-String -SimpleMatch -List 'MÃ' | Select-Object Path, LineNumber",
  posix: "grep -rl 'MÃ' ~/.claude/projects",
};

const SKIPPED = { probe: "dò file", expected: "lỗi bình thường", hook_run: "hook chạy hộ, lỗi bình thường" } as const;

/** File mẫu để user xem trên máy mình. Chữ duy nhất lấy từ transcript là trích đoạn đã che: prompt, câu của hook, một dòng của lỗi chưa hiểu. */
export function renderSamples(x: ExtractedSource, environment: SourceEnvironment, days: number): { readonly text: string; readonly count: number } {
  const { patterns } = x.report;
  const picked = pickSamples(patterns);
  const refused = pickRefused(patterns);
  const unnamed = patterns.flatMap((p) => (p.kind === "shell_error" && !p.countable && p.error !== "unclassified" ? [p] : [])).slice(0, SHOWN_GROUPS);
  const unknown = x.unknown.filter((g) => g.from !== "hook").slice(0, SHOWN_UNKNOWN);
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
    ...(picked.length === 0 ? ["Không tìm thấy mẫu nào.", ""] : picked.map((p, i) => sample(p, String(i + 1), x))),
    "## Lệnh bị từ chối",
    "",
    "Đếm riêng, **không tính vào bảng trên và không quyết định việc làm tiếp**: hook, quyền chặn, hoặc Claude gọi tool sai tham số. Chấm hay không tuỳ bạn. Hook chặn đúng việc cần chặn vẫn đáng ghi là chỗ vướng nếu Claude cứ lặp lại lệnh đó.",
    "",
    ...(refused.length === 0 ? ["Không có.", ""] : refused.map((p, i) => sample(p, `T${i + 1}`, x))),
    ...hookSection(x),
    "## Lỗi chưa hiểu",
    "",
    `Không tính là mẫu. Mỗi dòng là một câu lỗi đã che, gặp nhiều session đứng trước, tối đa ${SHOWN_UNKNOWN} dòng. Câu nào là chỗ vướng thật thì kể lại bằng lời của bạn, bỏ tên dự án và tên khách hàng.`,
    "",
    ...list(unknown.map((g) => unknownRow(g, x.toolUseIds))),
    "## Biết loại lỗi, chưa đủ cụ thể",
    "",
    "Không tính là mẫu: không biết của lệnh nào, hoặc là script viết tại chỗ nên mỗi lần một kiểu.",
    "",
    ...list(unnamed.map((p) => `- ${KIND[p.error]}, lệnh ${quoted(p.command ?? "nhiều lệnh")}: ${p.signals.length} lần, ${p.sessions} session; gần nhất: ${pointer(p.signals[0], x.toolUseIds)}`)),
    "## Bộ lọc đã bỏ qua",
    "",
    "Coi là bình thường: test, lint, build đỏ, kể cả khi hook chạy hộ; tìm không thấy; dò file. Thấy lệnh nào không nên bỏ thì ghi lại.",
    "",
    ...list(x.counts.skipped.slice(0, SHOWN_GROUPS).map((s) => `- ${quoted(s.command)}: ${s.count} lần (${SKIPPED[s.reason]})`)),
  ].join("\n");
  return { text, count: picked.length };
}

/** File tín hiệu cho 203 (201 AC-10): theo hợp đồng ADR-0081, chỉ các nhóm từ 2 session. */
export function renderSignals(x: ExtractedSource, environment: SourceEnvironment, days: number): string {
  const report: SignalReport = { ...x.report, patterns: x.report.patterns.filter((p) => p.sessions >= 2) };
  const { status, from, to } = x.source;
  return `${JSON.stringify({ ...report, source: { environment, days, status, from, to } }, null, 1)}\n`;
}
