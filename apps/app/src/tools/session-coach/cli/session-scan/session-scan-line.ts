import type { SourceReport } from "../../contexts/session-reading/application/read-session-source.ts";
import type { CountedCode } from "../../contexts/session-reading/domain/source-tally.ts";

/** Dòng in của `session-scan` (200 AC-12): chỉ mã, số đếm, thời gian, ngày, phiên bản đã lọc. Không nhận chữ nào khác của transcript. */
export const PREFIX = "session-scan";
export const MAX_VERSION_LINES = 40;
export const MAX_CODE_LINES = 10;

export function line(...parts: Array<string | number>): string {
  return `${[PREFIX, ...parts].join(" ")}\n`;
}

const pairs = (o: Readonly<Record<string, number | string | null>>): string => Object.entries(o).map(([k, v]) => `${k}=${v ?? "none"}`).join(" ");
const list = (codes: readonly CountedCode[], sep = "="): string => (codes.length === 0 ? "none" : codes.map((c) => `${c.code}${sep}${c.count}`).join(" "));

/** Mọi dòng số đếm của một nguồn, sau dòng `SOURCE`. */
export function reportLines(label: string, r: SourceReport): string[] {
  const { failed, ...files } = r.files;
  const failedCodes = Object.entries(failed).map(([code, count]) => ({ code, count }));
  const shown = r.versions.slice(-MAX_VERSION_LINES);
  const hidden = r.versions.slice(0, -MAX_VERSION_LINES);
  const { total, ...lines } = r.lines;
  return [
    line("TIME", label, pairs({ listMs: r.listMs, readMs: r.readMs, mib: (r.bytes / 1024 / 1024).toFixed(1) })),
    line("FILES", label, pairs(files), `failed=${failedCodes.length === 0 ? "none" : failedCodes.map((c) => `${c.code}:${c.count}`).join(",")}`),
    line("SESSIONS", label, pairs({ sessions: r.sessions, from: r.from, to: r.to, activeDays: r.activeDays, forkedFiles: r.forkedFiles })),
    line("ENTRYPOINTS", label, list(r.entrypoints)),
    line("PROMPTS", label, pairs(r.prompts)),
    line("TOOLS", label, pairs(r.tools)),
    line("LINES", label, pairs({ total, ...lines })),
    ...(hidden.length > 0 ? [line("VERSIONS_HIDDEN", label, `count=${hidden.length}`, `lines=${hidden.reduce((n, v) => n + v.lines, 0)}`)] : []),
    ...shown.map((v) => line("VERSION", label, `v=${v.version}`, pairs({ lines: v.lines, unknownType: v.unknownType, badShape: v.badShape, badJson: v.badJson }))),
    ...r.unknownTypes.slice(0, MAX_CODE_LINES).map((c) => line("UNKNOWN_TYPE", label, `type=${c.code}`, `lines=${c.count}`)),
    ...r.badShapes.map((c) => line("BAD_SHAPE", label, `reason=${c.code}`, `lines=${c.count}`)),
  ];
}
