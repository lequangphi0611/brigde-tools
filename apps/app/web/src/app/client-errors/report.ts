/**
 * Trang hỏng nào được báo và báo gì (221, AC-11, AC-12). Thuần: không đụng DOM, router hay mạng. Chỉ đọc tên lỗi và vị trí; thông điệp,
 * stack, địa chỉ không bao giờ đi vào báo cáo.
 */
import { PageLoadError } from "../../shared/router/lazy-pages.ts";
import { AdminOnlyDenied, ToolAccessDenied } from "../../shared/router/tool-guard.ts";
import { ROUTE_USAGE } from "../usage/screen.ts";

export type ClientErrorCode = "render_failed" | "script_error" | "promise_rejected" | "asset_failed";

export interface Found {
  readonly code: ClientErrorCode;
  readonly at?: string;
}

export interface ClientError extends Found {
  readonly tool: string;
}

/** Đúng dạng server nhận (`server/monitoring/error-api.ts`): file Vite build ra dưới `/assets/`. */
const ASSET = /^\/assets\/([A-Za-z0-9_.-]{1,80}-[A-Za-z0-9_-]{8}\.js)$/;
/** Đuôi `<url>:<dòng>:<cột>` của một khung stack, kiểu Chrome (`at f (url:1:2)`) lẫn Firefox, Safari (`f@url:1:2`). */
const FRAME = /([a-z][a-z0-9+.-]*:\/\/[^\s()]*?):(\d+):(\d+)\)?\s*$/i;

interface Position {
  /** Ném từ ngoài app (extension, origin khác). */
  readonly foreign: boolean;
  readonly at?: string;
}

function urlOf(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

const atOf = (url: URL, line: string | number, column: string | number): string | undefined => {
  const file = ASSET.exec(url.pathname)?.[1];
  return file !== undefined && Number(line) > 0 && Number(line) < 1e7 && Number(column) < 1e7 ? `${file}:${line}:${column}` : undefined;
};

/** Khung đầu có địa chỉ cho biết lỗi của ai; vị trí là khung đầu thuộc file đã build của app. */
export function appFrame(stack: unknown, origin: string): Position {
  if (typeof stack !== "string") return { foreign: false };
  const lines = stack.split("\n");
  // Chrome mở đầu stack bằng thông điệp: chỉ đọc dòng khung. Firefox, Safari không có thông điệp.
  const frames = lines.filter((line) => /^\s*at /.test(line));
  let first = true;
  for (const line of frames.length > 0 ? frames : lines) {
    const match = FRAME.exec(line);
    const url = match && urlOf(match[1]!);
    if (!url) continue;
    if (url.origin !== origin) {
      if (first) return { foreign: true };
      continue;
    }
    first = false;
    const at = atOf(url, match[2]!, match[3]!);
    if (at !== undefined) return { foreign: false, at };
  }
  return { foreign: false };
}

const field = (value: unknown, name: "name" | "stack"): unknown => (typeof value === "object" && value !== null ? (value as Error)[name] : undefined);
const found = (code: ClientErrorCode, at: string | undefined): Found => (at === undefined ? { code } : { code, at });

export interface WindowError {
  readonly message: string;
  readonly filename: string;
  readonly lineno: number;
  readonly colno: number;
  readonly error: unknown;
}

export function fromWindowError({ message, filename, lineno, colno, error }: WindowError, origin: string): Found | null {
  if (message.includes("ResizeObserver loop") || field(error, "name") === "AbortError") return null;
  // Script khác origin không cho biết gì.
  if (!filename && message.startsWith("Script error")) return null;
  const file = urlOf(filename);
  if (file && file.origin !== origin) return null;
  const frame = appFrame(field(error, "stack"), origin);
  if (!file && frame.foreign) return null;
  return found(error instanceof PageLoadError ? "asset_failed" : "script_error", frame.at ?? (file ? atOf(file, lineno, colno) : undefined));
}

export function fromRejection(reason: unknown, origin: string): Found | null {
  if (field(reason, "name") === "AbortError") return null;
  const frame = appFrame(field(reason, "stack"), origin);
  if (frame.foreign) return null;
  return found(reason instanceof PageLoadError ? "asset_failed" : "promise_rejected", frame.at);
}

/**
 * Lỗi error boundary của router bắt được. `matchErrors` là lỗi `beforeLoad`/loader đang giữ ở các match: router cũng ném chúng vào
 * boundary nhưng đó không phải lỗi vẽ (thường là mạng).
 */
export function fromCaught(error: unknown, matchErrors: readonly unknown[], origin: string): Found | null {
  if (error instanceof ToolAccessDenied || error instanceof AdminOnlyDenied) return null;
  const at = appFrame(field(error, "stack"), origin).at;
  if (error instanceof PageLoadError) return found("asset_failed", at);
  return matchErrors.includes(error) ? null : found("render_failed", at);
}

/** Tool của màn đang mở. Trang cấu hình tính cho tool của nó, khu Quản trị là `admin`, còn lại và đường lạ là `app`. */
export function toolOfScreen(matches: ReadonlyArray<{ readonly routeId: string; readonly status: string }>): string {
  const id = matches.at(-1)?.routeId;
  if (id === undefined || !(id in ROUTE_USAGE) || matches.some((m) => m.status === "notFound")) return "app";
  const area = id.split("/")[1] ?? "";
  return ROUTE_USAGE[id] ?? (area === "admin" || Object.values(ROUTE_USAGE).some((tool) => tool === area) ? area : "app");
}

export interface ErrorSession {
  readonly state: string;
  readonly user?: { readonly username: string; readonly mustChangePassword?: boolean } | null;
}

export interface ReporterDeps {
  readonly send: (error: ClientError) => void;
  readonly session: () => ErrorSession | undefined;
  readonly tool: () => string;
  readonly limit?: number;
}

/** Chỉ báo khi đã đăng nhập; mỗi (tool, code, at) một lần cho mỗi người trong tab, cả tab không quá `limit` báo cáo. */
export function createReporter({ send, session, tool, limit = 50 }: ReporterDeps): (error: Found) => void {
  const seen = new Set<string>();
  let username: string | undefined;
  let sent = 0;
  return (error) => {
    const current = session();
    if (current?.state !== "authenticated" || !current.user || current.user.mustChangePassword) return;
    if (current.user.username !== username) {
      seen.clear();
      username = current.user.username;
    }
    const report: ClientError = { tool: tool(), ...error };
    const key = `${report.tool} ${report.code} ${report.at ?? ""}`;
    if (sent >= limit || seen.has(key)) return;
    seen.add(key);
    sent += 1;
    send(report);
  };
}
