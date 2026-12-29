import { duration } from "../../../shared/dossier/duration.ts";
import type { SessionDossier } from "../../../shared/dossier/session-dossier.ts";
import { linesOf } from "./check-findings.ts";
import { LASTING, type CoachFinding, type DropReason, type FixPlace } from "./finding.ts";

export interface FindingPage {
  readonly code: string;
  /** Tên dự án và giờ bắt đầu, để admin nhận ra session. Chỉ ở trang trên máy admin. */
  readonly project: string;
  readonly startedAt: string;
  readonly sentText: string;
  readonly dossier: SessionDossier;
  /** Bí danh → tên thật. */
  readonly aliases: ReadonlyMap<string, string>;
  readonly findings: readonly CoachFinding[];
  readonly dropped: readonly DropReason[];
  readonly note: string;
}

const PLACE: Readonly<Record<FixPlace, string>> = {
  claude_md: "thêm vào `CLAUDE.md` của dự án",
  skill: "tạo file `.claude/skills/<tên>/SKILL.md` trong dự án với nội dung này (đầu file cần `name` và `description`)",
  agent_brief: "thêm vào file của agent đó, `.claude/agents/<tên>.md`; agent có sẵn của Claude Code thì thêm vào `CLAUDE.md`",
  env: "thêm vào khối `env` của `.claude/settings.json` trong dự án",
  command: "dặn Claude câu này ở lần giao việc tới; vẫn gặp lại thì đưa vào `CLAUDE.md`",
  habit: "bạn làm khác đi một chút",
};
const SURENESS: Readonly<Record<CoachFinding["sureness"], string>> = { fair: "khá", some: "vừa", low: "thấp" };
const DROPPED: Readonly<Record<DropReason, string>> = {
  bad_shape: "viết thiếu phần hoặc quá dài",
  no_evidence: "không có dòng nào làm chứng",
  waiting_for_user: "chỉ dựa vào lúc chờ bạn",
  mostly_unknown: "dựa vào khoảng thời gian chưa rõ",
  too_small: "mất quá ít thời gian",
  unsafe_fix: "cách sửa không an toàn (link, tải về, nới quyền, bỏ kiểm)",
  duplicate: "trùng nhau",
  over_limit: "quá 3 phát hiện",
  rejected: "bị AI phản biện bác",
};

/** "2 điều bị AI phản biện bác, 1 điều không có dòng nào làm chứng". */
export function droppedText(dropped: readonly DropReason[]): string {
  const counts = new Map<DropReason, number>();
  for (const d of dropped) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${n} điều ${DROPPED[d]}`).join(", ");
}

/** Chương trình mà tên đứng sau nó là target hay script: bí danh `make-1` gồm cả chữ `make`. */
const RUNNERS: ReadonlyMap<string, string> = new Map([...["make", "pnpm", "yarn", "gradle", "gradlew", "mvn", "mvnw", "task"].map((x) => [x, x] as const), ["npm", "npm run"], ["bun", "bun run"]]);

/** Trả tên thật vào chỗ bí danh: cách sửa phải chép được ngay. `make-1` là `make <tên>`, trừ khi trong cùng lệnh đã có chữ `make`; `agent-2` chỉ là tên. */
function named(text: string, aliases: ReadonlyMap<string, string>): string {
  if (aliases.size === 0) return text;
  const any = [...aliases.keys()].sort((a, b) => b.length - a.length).map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return text.replace(new RegExp(String.raw`(?<![\p{L}\p{N}_-])\[?(${any})\]?(?![\p{L}\p{N}_-])`, "gu"), (_all: string, alias: string, at: number) => {
    const name = aliases.get(alias) as string;
    const kind = alias.replace(/-\d+$/, "");
    const runner = RUNNERS.get(kind);
    if (runner === undefined) return name;
    // Chương trình đã đứng ngay trước, chỉ cách bằng tuỳ chọn của nó hay một bí danh khác: `make -C apps/web make-1`.
    const before = new RegExp(String.raw`(?<![\w-])${kind}(( run)?(?: -{1,2}[\w-]+(?:[= ][\w./@-]+)?| [\w-]+-\d+)*( run)?) $`).exec(text.slice(0, at));
    if (before === null) return `${runner} ${name}`;
    return runner === kind || before[2] !== undefined || before[3] !== undefined ? name : `run ${name}`;
  });
}

const MAX_LINES = 8;
/** Các dòng làm chứng. Với lời sửa thì kèm câu Claude ngay trước đó, để admin nhớ ra mình đang sửa chuyện gì. */
function proof(f: CoachFinding, p: FindingPage, lines: ReadonlyMap<string, string>): readonly string[] {
  const before = new Map<string, string>();
  if (f.kind === "repeated_correction") {
    let claude: string | null = null;
    for (const e of p.dossier.entries) {
      if (e.kind !== "spoken") continue;
      if (e.by === "claude") claude = e.id;
      else if (e.by === "user" && claude !== null) before.set(e.id, claude);
    }
  }
  const ids = f.evidence.filter((id) => lines.has(id));
  const shown = [...new Set(ids.slice(0, MAX_LINES).flatMap((id) => [...(before.has(id) && lines.has(before.get(id) as string) ? [before.get(id) as string] : []), id]))];
  return [...shown.map((id) => `    ${named(lines.get(id) as string, p.aliases)}`), ...(ids.length > MAX_LINES ? ["", `và ${ids.length - MAX_LINES} dòng nữa.`] : [])];
}

/** Trang phát hiện (203 AC-8), như lời khuyên của một đồng nghiệp. Chỉ ở trên máy admin: có tên thật và trích đoạn. */
export function findingPage(p: FindingPage): string {
  const lines = linesOf(p.sentText);
  const head = [`# Soi session ${p.code}`, "", `${p.project}, bắt đầu ${p.startedAt}, dài ${duration(p.dossier.ms)}.`, ""];
  const tail = [
    ...(p.dropped.length === 0 || p.findings.length === 0 ? [] : [`AI còn nêu ${p.dropped.length} điều nữa nhưng không qua được bước kiểm: ${droppedText(p.dropped)}.`, ""]),
    ...(p.dossier.assessed ? [] : ["Session này chưa xong hoặc quá ngắn, nên các con số chưa nói lên nhiều.", ""]),
    "Trang này có tên thật và lời bạn gõ, nên đừng gửi đi. Báo lại thì chỉ cần số của phát hiện và câu trả lời.",
    "",
  ];
  if (p.findings.length === 0) {
    const what = p.dropped.length > 0
      ? ["## Không có phát hiện nào đủ chắc", "", `AI có nêu ${p.dropped.length} điều, nhưng tool loại hết: ${droppedText(p.dropped)}.`]
      : ["## Không có gì đáng sửa", "", p.note === "" ? "AI không thấy chỗ nào vừa có bằng chứng vừa đáng sửa trong session này." : named(p.note, p.aliases)];
    return [...head, ...what, "", "Nếu bạn nhớ session này có chỗ vướng rõ mà tool bỏ sót, hãy báo lại: đó cũng là một lỗi của tool.", "", ...tail].join("\n");
  }
  const body = p.findings.flatMap((f, i) => {
    // Mới thấy một lần thì chưa đáng để mọi session sau phải mang thêm một luật.
    const wait = !f.repeated && LASTING.has(f.fix.place);
    return [
      `## ${i + 1}. ${named(f.title, p.aliases)}`,
      "",
      `${f.repeated ? "Lặp lại ở nhiều session" : "Mới thấy ở session này"}. Độ chắc: ${SURENESS[f.sureness]}.`,
      "",
      "**Thấy** (tool đo, không phải AI nói):",
      "",
      ...f.seen.map((s) => `- ${named(s, p.aliases)}`),
      "",
      ...proof(f, p, lines),
      "",
      ...(f.why === "" ? [] : [`**Có lẽ vì** (AI đoán): ${named(f.why, p.aliases)}`, ""]),
      ...(f.otherwise === "" ? [] : [`**Cách hiểu khác:** ${named(f.otherwise, p.aliases)}`, ""]),
      wait ? `**Cách sửa để dành:** mới thấy ở một session nên chưa cần sửa ngay. Gặp lại thì ${PLACE[f.fix.place]}:` : `**Cách sửa:** ${PLACE[f.fix.place]}:`,
      "",
      "~~~~",
      named(f.fix.text, p.aliases),
      "~~~~",
      "",
      `**Biết là có ích khi:** xem ${named(f.recheck, p.aliases)}.`,
      "",
      `Trả lời một trong bốn: ${wait ? "đúng, để dành" : "đúng, sẽ sửa"} / đúng, bỏ qua / đã biết / sai (sai ở đâu).`,
      "",
    ];
  });
  return [...head, ...body, "---", "", ...tail].join("\n");
}
