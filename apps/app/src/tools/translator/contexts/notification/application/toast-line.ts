import type { ToastKind, ToastErrorCode } from "../domain/toast-kind.ts";

// Dòng log `[toast] …`: chỉ mã và số; không title, tên project, node id, URL, đường dẫn (AC-18).

export function formatToastStartLine(s: { pending: number; interrupted: number }): string {
  return `[toast] START pending=${s.pending} interrupted=${s.interrupted}`;
}

export function formatToastOkLine(s: { kind: ToastKind; ms: number }): string {
  return `[toast] OK kind=${s.kind} ms=${Math.max(0, Math.round(s.ms))}`;
}

export function formatToastFailLine(s: { kind: ToastKind; reason: ToastErrorCode; exitCode?: number }): string {
  const code = s.reason === "process_failed" && s.exitCode !== undefined && Number.isInteger(s.exitCode) ? ` code=${s.exitCode}` : "";
  return `[toast] FAIL kind=${s.kind} reason=${s.reason}${code}`;
}

export function formatToastStorageLine(s: { sqliteCode?: number }): string {
  return s.sqliteCode !== undefined ? `[toast] FAIL storage sqlite=${s.sqliteCode}` : "[toast] FAIL storage";
}
