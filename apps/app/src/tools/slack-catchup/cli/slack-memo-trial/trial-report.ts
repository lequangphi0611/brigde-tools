import type { CatchupMemo, MemoMention } from "../../contexts/catchup/application/merge-memo.ts";
import type { ChannelTranscriptRead } from "../../contexts/catchup/application/read-channel-transcript.ts";
import type { ChannelSummary } from "../../contexts/catchup/application/summarize-channel.ts";
import { NOTE_GROUPS, type NoteGroup } from "../../contexts/catchup/domain/channel-notes.ts";
import type { ChannelTranscript } from "../../contexts/catchup/domain/channel-transcript.ts";
import type { MemoPoint } from "../../contexts/catchup/domain/memo-merge.ts";
import { slackMessageLink } from "../../contexts/catchup/domain/slack-message-link.ts";
import { vnTimeOf } from "../../contexts/catchup/domain/summary-prompt.ts";

/**
 * Ba file chấm thử của `slack-memo-trial` (172). Thuần: chỉ dựng chữ Markdown, không I/O. File có nội dung Slack (chữ của ý, tên
 * channel, tên người) nhưng **không** có tin gốc: mỗi mã tin dẫn link về Slack (do code dựng từ `ts`), để người chấm mở tin thật.
 */
export const TRIAL_FILES = { memo: "memo.md", points: "points.md", scoring: "scoring.md" } as const;

export const GROUP_LABEL: Readonly<Record<NoteGroup, string>> = {
  waiting_on_me: "Việc đang chờ tôi",
  decided: "Quyết định đã chốt",
  deadline_scope_change: "Thay đổi deadline, phạm vi",
  open_issue: "Vấn đề còn mở",
  fyi: "Nên biết",
};

export interface TrialReportChannel {
  readonly label: string;
  readonly id: string;
  readonly name: string;
  readonly isPrivate: boolean;
  /** `ok` hoặc trạng thái đọc lỗi (`failed`, `rate_limited`, `deadline`, `not_read`). */
  readonly readStatus: string;
  readonly read: ChannelTranscriptRead | null;
  /** `null` = chưa tóm. */
  readonly summary: ChannelSummary | null;
}

export interface TrialReportInput {
  readonly generatedAt: Date;
  readonly period: { readonly from: string; readonly to: string };
  readonly lookbackDays: number;
  readonly workspaceUrl: string;
  readonly channels: readonly TrialReportChannel[];
  readonly memo: CatchupMemo;
  readonly people: ReadonlyMap<string, string>;
  readonly model: string | null;
}

/**
 * Một dòng chữ thường (chữ do AI hay người khác viết): không ký tự điều khiển, không thẻ HTML, không thành ảnh, link hay mã Markdown. Khung
 * xem Markdown có thể tự tải ảnh ngoài, nên địa chỉ trong chữ cũng bị tách ra để không trình xem nào tự nhận là link.
 */
export function oneLine(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\`[\]]/g, "\\$&")
    .replace(/:\/\//g, ": //")
    .replace(/\bwww\./gi, "www .")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

interface MessageRef {
  readonly ts: string;
  readonly threadTs: string | null;
  readonly userId: string | null;
}

function messageIndex(t: ChannelTranscript | null | undefined): Map<string, MessageRef> {
  const out = new Map<string, MessageRef>();
  for (const it of t?.items ?? []) {
    if (it.kind === "message") out.set(it.message.code, { ts: it.message.ts, threadTs: null, userId: it.message.userId });
    else for (const m of [it.root, ...it.replies]) out.set(m.code, { ts: m.ts, threadTs: it.root.ts, userId: m.userId });
  }
  return out;
}

function refOf(input: TrialReportInput, channel: TrialReportChannel, index: Map<string, MessageRef>, code: string): string {
  const m = index.get(code);
  if (m === undefined) return code;
  const link = slackMessageLink(input.workspaceUrl, channel.id, m.ts, m.threadTs);
  const who = m.userId === null ? "?" : oneLine(input.people.get(m.userId) ?? m.userId);
  return `${link === null ? code : `[${code}](${link})`} ${vnTimeOf(m.ts)} · ${who}`;
}

function channelLine(c: TrialReportChannel): string {
  return `${c.label} = #${oneLine(c.name)}${c.isPrivate ? " (riêng tư)" : ""}`;
}

function header(input: TrialReportInput, title: string): string[] {
  return [
    `# ${title}`,
    "",
    `- Kỳ nghỉ: ${input.period.from} → ${input.period.to} (giờ VN), đọc lùi ${input.lookbackDays} ngày`,
    `- Tạo lúc: ${input.generatedAt.toISOString()} · Model gateway báo: ${oneLine(input.model ?? "không rõ")}`,
    `- Channel: ${input.channels.map(channelLine).join("; ")}`,
    "",
    "> File có nội dung Slack: chỉ để trên máy này, không gửi đi, không commit. Chấm xong thì xoá bằng `pnpm -s slack-memo-trial --delete`.",
    "",
  ];
}

const pointLine = (p: MemoPoint): string => `- **${p.code}** (${GROUP_LABEL[p.group]}) ${oneLine(p.text)}`;

/** memo.md: memo gộp theo 5 nhóm, rồi ý bị rơi, việc chờ tôi bị gộp sang nhóm khác, tin nhắc tên, độ phủ. */
export function renderMemoFile(input: TrialReportInput): string {
  const { memo } = input;
  const lines = header(input, "Memo gộp (chấm thử 172)");
  lines.push(`Trạng thái gộp: **${memo.status}**${memo.reason ? ` (${memo.reason})` : ""}. Mỗi mục dẫn mã ý; mở points.md để xem ý và tin gốc.`, "");
  for (const g of NOTE_GROUPS) {
    lines.push(`## ${GROUP_LABEL[g]}`, "");
    const items = memo.items.filter((i) => i.group === g);
    if (items.length === 0) lines.push("_(không có)_");
    for (const item of items) lines.push(`- ${oneLine(item.text)} [${item.pointCodes.join(", ")}]`);
    lines.push("");
  }
  lines.push("## Ý bị rơi khi gộp (code tìm: không mục nào dẫn)", "");
  if (memo.droppedPoints.length === 0) lines.push("_(không có)_");
  for (const p of memo.droppedPoints) lines.push(pointLine(p));
  lines.push("", "## Việc đang chờ tôi bị gộp sang nhóm khác (code tìm)", "");
  if (memo.waitingMoved.length === 0) lines.push("_(không có)_");
  for (const p of memo.waitingMoved) lines.push(pointLine(p));
  lines.push("", "## Tin nhắc tên bạn (code lọc, không qua AI)", "");
  lines.push(...mentionLines(input, memo.mentions), "", "## Độ phủ", "");
  lines.push(...coverageLines(input), "");
  return lines.join("\n");
}

function mentionLines(input: TrialReportInput, mentions: readonly MemoMention[]): string[] {
  if (mentions.length === 0) return ["_(không có tin nào gắn @ bạn hay gọi tên bạn)_"];
  return mentions.map((m) => {
    const channel = input.channels.find((c) => c.label === m.channel);
    const ref = channel ? refOf(input, channel, messageIndex(channel.read?.transcript), m.code) : m.code;
    const how = m.kind === "tag" ? "gắn @" : "gọi tên";
    return `- ${m.channel} ${ref} (${how}): ${m.covered ? "có ý trong memo dựa vào tin này" : "**chưa có ý nào trong memo dựa vào tin này**"}`;
  });
}

function coverageLines(input: TrialReportInput): string[] {
  const out: string[] = [];
  for (const c of input.channels) {
    const r = c.read;
    const read = r
      ? `đọc ok: ${r.transcript.messages} tin, ${r.transcript.threads} thread, ${r.transcript.truncated} tin bị cắt, ${r.threadsSkipped} thread không đọc trả lời (vượt --max-threads), ${r.oldThreads} thread cũ có trả lời mới, cần đọc lùi ${r.lookbackNeededDays}/${input.lookbackDays} ngày`
      : `đọc: ${c.readStatus}`;
    const s = c.summary;
    const sum = s
      ? `tóm ${s.status}${s.stopReason ? ` (${s.stopReason})` : ""}: ${s.points.length} ý, ${s.coverage.chunks} phần (${s.coverage.chunksFailed} lỗi, ${s.coverage.chunksNotRun} chưa chạy), ${s.coverage.aiCalls} lần gọi AI (${s.coverage.retries} hỏi lại), ${s.coverage.threadsUnjudged.length} thread chưa phán quyết, ${s.coverage.messagesUnsummarized} tin chưa tóm, ${s.coverage.invalidCodes} mã tin lạ, ${s.coverage.droppedPoints} ý AI bị bỏ`
      : "tóm: chưa chạy";
    out.push(`- ${c.label}: ${read}; ${sum}`);
  }
  const m = input.memo;
  out.push(
    `- Gộp: ${m.status}${m.reason ? ` (${m.reason})` : ""}, ${m.items.length} mục từ ${m.points.length} ý (${m.duplicates} ý trùng hẳn đã bỏ), ${m.droppedPoints.length} ý bị rơi, ${m.waitingMoved.length} việc chờ tôi bị gộp sang nhóm khác, ${m.invalidCodes} mã ý lạ, ${m.droppedItems} mục bị bỏ, ${m.mentions.length} tin nhắc tên (${m.mentions.filter((x) => !x.covered).length} chưa có ý)`,
  );
  return out;
}

/** points.md: danh sách ý của từng channel (gần như hướng A), mỗi ý kèm tin gốc dạng link. */
export function renderPointsFile(input: TrialReportInput): string {
  const lines = header(input, "Danh sách ý theo channel (chấm thử 172)");
  lines.push("Mỗi ý có mã ý (memo.md dẫn dạng `ch1-p3`) và các tin gốc mà ý dựa vào.", "");
  for (const c of input.channels) {
    lines.push(`## ${channelLine(c)}`, "");
    const s = c.summary;
    if (s === null) {
      lines.push(`_(chưa tóm: đọc ${c.readStatus})_`, "");
      continue;
    }
    const index = messageIndex(c.read?.transcript);
    for (const g of NOTE_GROUPS) {
      const points = s.points.filter((p) => p.group === g);
      if (points.length === 0) continue;
      lines.push(`### ${GROUP_LABEL[g]}`, "");
      for (const p of points) lines.push(`- **${c.label}-${p.code}** ${oneLine(p.text)} — tin: ${p.messageCodes.map((code) => refOf(input, c, index, code)).join("; ")}`);
      lines.push("");
    }
    if (s.points.length === 0) lines.push("_(không có ý nào)_", "");
    const nothing = s.verdicts.filter((v) => v.verdict === "nothing").length;
    lines.push(`Thread: ${s.verdicts.length - nothing} có ý, ${nothing} không có gì, ${s.coverage.threadsUnjudged.length} chưa phán quyết.`, "");
  }
  return lines.join("\n");
}

/** scoring.md: phiếu chấm theo "Cách chấm ở 172" của lộ trình; người chấm chỉ báo lại số đếm. */
export function renderScoringFile(input: TrialReportInput): string {
  const m = input.memo;
  const lines = header(input, "Phiếu chấm thử 172");
  lines.push(
    "Chỉ báo lại **số đếm** (không dán nội dung Slack vào chat hay issue).",
    "",
    "Code đã đếm:",
    `- Ý trong danh sách: ${m.points.length}; ý bị rơi khi gộp: ${m.droppedPoints.length}; việc chờ tôi bị gộp sang nhóm khác: ${m.waitingMoved.length}`,
    `- Tin nhắc tên bạn: ${m.mentions.length}; chưa có ý trong memo: ${m.mentions.filter((x) => !x.covered).length}`,
    "",
    "Bạn đếm (đọc lại channel gốc trên Slack):",
    "1. Việc đang chờ tôi có trong channel gốc nhưng **thiếu ở points.md** (lỗi bước tóm): ___",
    "2. Ý có trong points.md nhưng **sai hoặc mờ trong memo.md** (lỗi bước gộp): ___",
    "3. Chọn 10 ý bất kỳ trong points.md, mở link tin gốc: số ý sai so với tin gốc: ___ / 10 (trong đó ở nhóm Việc đang chờ tôi: ___)",
    "4. Bản nào giúp bắt đầu làm việc nhanh hơn: memo.md / points.md / như nhau: ___",
    "5. Thời gian từ lúc mở memo.md tới lúc biết việc đầu tiên cần làm (phút): ___",
    "6. Link tin gốc mở đúng tin (đúng/sai/không mở được): ___",
    "",
  );
  return lines.join("\n");
}
