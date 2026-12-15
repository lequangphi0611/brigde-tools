import type { ProjectMappingDto } from "./project-mapping-dto.ts";

/**
 * Copy của nội dung chỉ đọc một bộ rule được share (100 mục UI, "Nội dung chỉ đọc"). Nhãn ô và kiểu log là đúng chữ của trang bộ rule 093
 * (`features/rules/rules-copy.ts` `copy.label`, `copy.kindA`/`kindB`); test của `share-logic` khoá hai bên bằng nhau.
 */
export const viewCopy = {
  owner: (name: string) => `Người share: ${name}`,
  version: (v: number) => `Phiên bản ${v}`,
  instruction: "Instruction",
  noInstruction: "Không có instruction.",
  projects: (n: number) => `Bảng dự án (${n} dự án)`,
  projectsLabel: "Bảng dự án",
  rowTitle: (k: number, name: string) => (name === "" ? `Dự án ${k}` : `Dự án ${k} · ${name}`),
  label: {
    kind: "Kiểu log",
    defaultTicket: "Ticket log mặc định",
    workTypes: "Ticket theo loại việc",
    signals: "Dấu hiệu nhận diện",
    prefixes: "Tiền tố Jira",
    repos: "Repo",
    keywords: "Từ khoá",
    patterns: "Mẫu tham chiếu",
  },
  kind: { A: "A — log trên chính ticket đang làm", B: "B — log vào ticket cố định của dự án" },
  blank: "—",
  blankSr: "không có",
} as const;

/** Một dự án đã dựng sẵn để hiện chỉ đọc. Ô trống: `null` (ticket, loại việc) hoặc mảng rỗng (dấu hiệu, mẫu). */
export interface SharedRowView {
  readonly title: string;
  readonly kind: string;
  readonly defaultTicket: string | null;
  /** "<loại việc>: <ticket>" nối bằng ", ". */
  readonly workTypes: string | null;
  /** Mỗi nhóm dấu hiệu không rỗng một dòng: "Tiền tố Jira: …", "Repo: …", "Từ khoá: …". */
  readonly signals: readonly string[];
  readonly patterns: readonly string[];
}

/** Dự án thứ `index` (từ 0) → dòng hiển thị (thuần). */
export function sharedRowView(m: ProjectMappingDto, index: number): SharedRowView {
  const groups: Array<[string, readonly string[]]> = [
    [viewCopy.label.prefixes, m.signals.jiraPrefixes],
    [viewCopy.label.repos, m.signals.repos],
    [viewCopy.label.keywords, m.signals.keywords],
  ];
  return {
    title: viewCopy.rowTitle(index + 1, m.project),
    kind: viewCopy.kind[m.kind],
    defaultTicket: m.defaultLogTicket,
    workTypes: m.workTypeTickets.length === 0 ? null : m.workTypeTickets.map((w) => `${w.workType}: ${w.ticket}`).join(", "),
    signals: groups.filter(([, items]) => items.length > 0).map(([label, items]) => `${label}: ${items.join(", ")}`),
    patterns: m.referencePatterns,
  };
}
