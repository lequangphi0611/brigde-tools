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
  skill: "tạo một skill với nội dung này",
  agent_brief: "thêm vào lời giao việc cho agent",
  env: "thêm vào khối `env` của `settings.json`",
  command: "đổi cách chạy lệnh",
  habit: "bạn làm khác đi một chút",
};
const SURENESS: Readonly<Record<CoachFinding["sureness"], string>> = { fair: "khá", some: "vừa", low: "thấp" };
const DROPPED: Readonly<Record<DropReason, string>> = {
  bad_shape: "viết thiếu phần",
  no_evidence: "không có dòng nào làm chứng",
  waiting_for_user: "chỉ dựa vào lúc chờ bạn",
  mostly_unknown: "dựa vào khoảng thời gian chưa rõ",
  too_small: "mất quá ít thời gian",
  unsafe_fix: "cách sửa không an toàn (link, tải về, nới quyền, bỏ kiểm)",
  duplicate: "trùng nhau",
  over_limit: "quá 3 phát hiện",
  rejected: "bị AI phản biện bác",
};

/** "2 bị AI phản biện bác, 1 không có dòng nào làm chứng". */
export function droppedText(dropped: readonly DropReason[]): string {
  const counts = new Map<DropReason, number>();
  for (const d of dropped) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([d, n]) => `${n} ${DROPPED[d]}`).join(", ");
}

/** Chương trình mà tên đứng sau nó là target hay script: bí danh `make-1` gồm cả chữ `make`. */
const RUNNERS: ReadonlyMap<string, string> = new Map([...["make", "pnpm", "yarn", "gradle", "gradlew", "mvn", "mvnw", "task"].map((x) => [x, x] as const), ["npm", "npm run"], ["bun", "bun run"]]);

/** Trả tên thật vào chỗ bí danh: cách sửa phải chép được ngay. `make-1` là `make <tên>`; `agent-2`, `script-3` chỉ là tên. */
function named(text: string, aliases: ReadonlyMap<string, string>): string {
  let out = text;
  for (const [alias, name] of [...aliases].sort((a, b) => b[0].length - a[0].length)) {
    const kind = alias.replace(/-\d+$/, "");
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const runner = RUNNERS.get(kind);
    const before = runner === undefined ? "" : `(?:${kind}(?: run)? )?`;
    out = out.replace(new RegExp(String.raw`(?<![\p{L}\p{N}_-])${before}\[?${escaped}\]?(?![\p{L}\p{N}_-])`, "gu"), () => (runner === undefined ? name : `${runner} ${name}`));
  }
  return out;
}

/** Trang phát hiện (203 AC-8), như lời khuyên của một đồng nghiệp. Chỉ ở trên máy admin: có tên thật và trích đoạn. */
export function findingPage(p: FindingPage): string {
  const lines = linesOf(p.sentText);
  const head = [`# Soi session ${p.code}`, "", `${p.project}, bắt đầu ${p.startedAt}, dài ${duration(p.dossier.ms)}.`, ""];
  const tail = [
    ...(p.dropped.length === 0 ? [] : [`AI còn nêu ${p.dropped.length} điều nữa nhưng không qua được bước kiểm: ${droppedText(p.dropped)}.`, ""]),
    ...(p.dossier.assessed ? [] : ["Session này chưa xong hoặc quá ngắn, nên các con số chưa nói lên nhiều.", ""]),
    "Trang này có tên thật và lời bạn gõ, nên đừng gửi đi. Báo lại thì chỉ cần số của phát hiện và câu trả lời.",
    "",
  ];
  if (p.findings.length === 0) {
    return [...head, "## Không có gì đáng sửa", "", p.note === "" ? "AI không thấy chỗ nào vừa có bằng chứng vừa đáng sửa trong session này." : p.note, "", "Nếu bạn nhớ session này có chỗ vướng rõ mà tool bỏ sót, hãy báo lại: đó cũng là một lỗi của tool.", "", ...tail].join("\n");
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
      ...f.evidence.flatMap((id) => (lines.has(id) ? [`    ${named(lines.get(id) as string, p.aliases)}`] : [])),
      "",
      `**Có lẽ vì** (AI đoán): ${named(f.why, p.aliases)}`,
      "",
      ...(f.otherwise === "" ? [] : [`**Cũng có thể:** ${named(f.otherwise, p.aliases)}`, ""]),
      wait ? `**Cách sửa để dành:** mới thấy một session nên chưa cần đổi cấu hình. Gặp lại thì ${PLACE[f.fix.place]}:` : `**Cách sửa:** ${PLACE[f.fix.place]}:`,
      "",
      "~~~",
      named(f.fix.text, p.aliases),
      "~~~",
      "",
      `**Biết là có ích khi:** xem ${named(f.recheck, p.aliases)}.`,
      "",
      "Trả lời một trong bốn: đúng, sẽ sửa / đúng, bỏ qua / đã biết / sai (sai ở đâu).",
      "",
    ];
  });
  return [...head, ...body, "---", "", ...tail].join("\n");
}
