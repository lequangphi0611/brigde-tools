import type { JiraFlavor } from "../../shared/jira-flavor.ts";
import type { ProjectMappingDto } from "../../shared/project-mapping-dto.ts";
import type { RuleTicketCheckDto, RuleTicketStatus, RuleTicketStopDto, TicketCheckNotCheckedReason, TicketCheckOutcome } from "./api.ts";
import { ticketCheckCopy as c } from "./rules-copy.ts";
import type { RulesForm } from "./rules-logic.ts";

/**
 * Khối "Kiểm ticket trên Jira" (093b D-5, D-9, mục UI): state của lần kiểm, bỏ response cũ theo `(ruleSetId, version)` + số thứ tự,
 * nơi xuất hiện của từng khoá (tính từ bảng của phiên bản đã lưu) và copy theo trạng thái / lý do / loại Jira. Thuần, có test (AC-16).
 */

/** Một dòng bảng tối giản để tính nơi xuất hiện (từ `ruleSet.rows` vừa lưu hoặc từ form gốc đã lưu). */
export interface TicketPlaceRow {
  readonly project: string;
  readonly defaultLogTicket: string | null;
  readonly workTypes: readonly { readonly workType: string; readonly ticket: string }[];
}

export const placeRowsOfMappings = (rows: readonly ProjectMappingDto[]): readonly TicketPlaceRow[] =>
  rows.map((r) => ({ project: r.project, defaultLogTicket: r.defaultLogTicket, workTypes: r.workTypeTickets.map((w) => ({ workType: w.workType, ticket: w.ticket })) }));

export const placeRowsOfForm = (form: RulesForm): readonly TicketPlaceRow[] =>
  form.map((r) => ({
    project: r.project.trim(),
    defaultLogTicket: r.defaultLogTicket.trim() === "" ? null : r.defaultLogTicket,
    workTypes: r.workTypes.map((w) => ({ workType: w.workType.trim(), ticket: w.ticket })),
  }));

const norm = (key: string): string => key.trim().toUpperCase();

/** "Dùng ở: {dự án} ({phần}, {phần}); {dự án} ({phần})." theo thứ tự bảng; khoá không có trong bảng → `null`. */
export function whereText(rows: readonly TicketPlaceRow[], key: string): string | null {
  const k = norm(key);
  const places: string[] = [];
  for (const row of rows) {
    const parts: string[] = [];
    if (row.defaultLogTicket !== null && norm(row.defaultLogTicket) === k) parts.push(c.where.defaultPart);
    for (const w of row.workTypes) if (norm(w.ticket) === k) parts.push(c.where.workTypePart(w.workType));
    if (parts.length > 0) places.push(`${row.project} (${parts.join(", ")})`);
  }
  return places.length === 0 ? null : `${c.where.prefix}${places.join("; ")}.`;
}

/** Phiên bản được kiểm: bộ, số phiên bản và bảng của đúng phiên bản đó (để tính nơi xuất hiện kể cả khi form đã bẩn). */
export interface TicketCheckTarget {
  readonly ruleSetId: number;
  readonly version: number;
  readonly rows: readonly TicketPlaceRow[];
}

export type TicketCheckErrorCode = "app_error" | "not_found";

export type TicketCheckState =
  | { readonly phase: "idle"; readonly seq: number }
  | { readonly phase: "checking"; readonly seq: number; readonly target: TicketCheckTarget }
  | { readonly phase: "done"; readonly seq: number; readonly target: TicketCheckTarget; readonly check: RuleTicketCheckDto }
  | { readonly phase: "not_checked"; readonly seq: number; readonly target: TicketCheckTarget; readonly reason: TicketCheckNotCheckedReason }
  | { readonly phase: "error"; readonly seq: number; readonly target: TicketCheckTarget; readonly error: TicketCheckErrorCode };

export type TicketCheckAction =
  /** Bắt đầu một lần kiểm (tự chạy sau lưu có thay đổi, hoặc nút). `seq` do hook cấp, khác mọi lần trước. */
  | { readonly type: "start"; readonly seq: number; readonly target: TicketCheckTarget }
  /** Response của lần kiểm `seq` cho `(ruleSetId, version)`. */
  | { readonly type: "result"; readonly seq: number; readonly ruleSetId: number; readonly version: number; readonly outcome: TicketCheckOutcome }
  /** Đổi bộ đang xem: về chưa kiểm, mọi response đang chờ bị bỏ. */
  | { readonly type: "reset" };

export const INITIAL_TICKET_CHECK: TicketCheckState = { phase: "idle", seq: 0 };

/** Chuyển trạng thái. Response chỉ được nhận khi đang kiểm đúng lần đó (`seq`) và đúng `(ruleSetId, version)`; còn lại bị bỏ (AC-16). */
export function ticketCheckReducer(state: TicketCheckState, action: TicketCheckAction): TicketCheckState {
  switch (action.type) {
    case "start":
      return { phase: "checking", seq: action.seq, target: action.target };
    case "reset":
      return { phase: "idle", seq: state.seq + 1 };
    case "result": {
      if (state.phase !== "checking" || action.seq !== state.seq) return state;
      const { target } = state;
      if (action.ruleSetId !== target.ruleSetId || action.version !== target.version) return state;
      const o = action.outcome;
      switch (o.kind) {
        case "done":
          // Server trả kết quả của bộ/phiên bản khác: coi như thân sai.
          if (o.check.ruleSetId !== target.ruleSetId || o.check.version !== target.version) return { phase: "error", seq: state.seq, target, error: "app_error" };
          return { phase: "done", seq: state.seq, target, check: o.check };
        case "not_checked":
          return { phase: "not_checked", seq: state.seq, target, reason: o.reason };
        case "not_found":
          return { phase: "error", seq: state.seq, target, error: "not_found" };
        case "app_error":
          return { phase: "error", seq: state.seq, target, error: "app_error" };
      }
    }
  }
}

/** Số ticket cần xem lại của đúng phiên bản vừa lưu (192: nói cạnh nút Lưu); 0 = không nói gì. */
export function savedTicketWarning(state: TicketCheckState, setId: number | null, savedVersion: number | null): number {
  if (state.phase !== "done" || state.target.ruleSetId !== setId || state.target.version !== savedVersion) return 0;
  return state.check.tickets.filter((t) => t.status === "not_found" || t.status === "forbidden").length;
}

// ---- Mô hình hiển thị ----

export type TicketCheckBlockState = "idle" | "checking" | "done" | "not_checked" | "error";

export interface TicketCheckCountLine {
  readonly id: "ok-count" | "warn-count" | "unchecked-count";
  readonly count: number;
  readonly text: string;
}

export interface TicketCheckItemView {
  readonly key: string;
  readonly status: Exclude<RuleTicketStatus, "ok">;
  readonly text: string;
  readonly where: string | null;
}

export interface TicketCheckView {
  readonly state: TicketCheckBlockState;
  /** `data-version`: phiên bản nút sẽ kiểm (idle) hoặc phiên bản của lần kiểm; vắng khi bộ chưa có phiên bản. */
  readonly version: number | undefined;
  readonly button: { readonly label: string; readonly retryIcon: boolean; readonly disabled: boolean; readonly busy: boolean };
  /** "Lưu trước rồi kiểm.": chỉ khi nút vô hiệu vì form bẩn hoặc chưa có phiên bản. */
  readonly hint: string | null;
  readonly idle: string | null;
  readonly checking: string | null;
  readonly stale: string | null;
  readonly counts: readonly TicketCheckCountLine[];
  readonly reason: { readonly code: string; readonly text: string } | null;
  readonly empty: string | null;
  readonly error: { readonly code: TicketCheckErrorCode; readonly text: string } | null;
  readonly connectLink: boolean;
  readonly settingsLink: boolean;
  readonly items: readonly TicketCheckItemView[];
}

export interface TicketCheckContext {
  /** Bộ đang xem. */
  readonly setId: number;
  /** Phiên bản đã lưu của bộ đang xem (`null`: chưa có phiên bản). */
  readonly baseVersion: number | null;
  readonly dirty: boolean;
  readonly saving: boolean;
  /** Loại Jira cho câu "chưa kết nối" (đã qua `copyFlavorOf`: đang tải / lỗi → `server`). */
  readonly flavor: JiraFlavor;
  readonly isAdmin: boolean;
}

/** Câu lý do dừng giữa chừng (`stopped`, lỗi chung của Jira). */
export function stoppedText(stop: RuleTicketStopDto): string {
  switch (stop.kind) {
    case "unreachable":
      return c.stoppedPrefix + (stop.reason === "timeout" ? c.stopped.timeout : c.stopped.unreachable);
    case "http":
      return c.stoppedPrefix + c.stopped.http(stop.status);
    case "redirect":
    case "not_jira":
      return c.stoppedPrefix + c.stopped.notJira;
  }
}

/** Câu 409 (chưa kiểm được vì kết nối Jira). */
export function notCheckedText(reason: TicketCheckNotCheckedReason, flavor: JiraFlavor): string {
  return reason === "not_connected" ? c.notChecked.not_connected[flavor] : c.notChecked[reason];
}

/** Mô hình của khối từ state + ngữ cảnh trang. Kết quả của bộ khác bộ đang xem không bao giờ hiện (về idle). */
export function ticketCheckView(raw: TicketCheckState, ctx: TicketCheckContext): TicketCheckView {
  const s: TicketCheckState = raw.phase !== "idle" && raw.target.ruleSetId !== ctx.setId ? { phase: "idle", seq: raw.seq } : raw;
  const checking = s.phase === "checking";
  const blockedByForm = ctx.baseVersion === null || ctx.dirty;
  const disabled = blockedByForm || ctx.saving || checking;
  const label = s.phase === "idle" ? c.button.run : checking ? c.button.checking : c.button.rerun;
  const view: TicketCheckView = {
    state: s.phase,
    version: s.phase === "idle" ? (ctx.baseVersion ?? undefined) : s.target.version,
    button: { label, retryIcon: s.phase === "done" || s.phase === "not_checked" || s.phase === "error", disabled, busy: checking },
    hint: blockedByForm ? c.hint : null,
    idle: s.phase === "idle" ? (ctx.baseVersion === null ? c.idleNoVersion : c.idle(ctx.baseVersion)) : null,
    checking: checking ? c.checking : null,
    stale: null,
    counts: [],
    reason: null,
    empty: null,
    error: null,
    connectLink: false,
    settingsLink: false,
    items: [],
  };
  switch (s.phase) {
    case "idle":
    case "checking":
      return view;
    case "error":
      return { ...view, error: { code: s.error, text: c.error[s.error] } };
    case "not_checked":
      return {
        ...view,
        reason: { code: s.reason, text: notCheckedText(s.reason, ctx.flavor) },
        connectLink: s.reason !== "jira_url_not_set",
        settingsLink: s.reason === "jira_url_not_set" && ctx.isAdmin,
      };
    case "done": {
      const { tickets, stopped } = s.check;
      const n = (st: RuleTicketStatus) => tickets.filter((t) => t.status === st).length;
      const ok = n("ok");
      const warn = n("not_found") + n("forbidden");
      const unchecked = n("unchecked") + n("skipped");
      const counts: TicketCheckCountLine[] = [];
      if (ok > 0) counts.push({ id: "ok-count", count: ok, text: c.okCount(ok) });
      if (warn > 0) counts.push({ id: "warn-count", count: warn, text: c.warnCount(warn) });
      if (unchecked > 0) counts.push({ id: "unchecked-count", count: unchecked, text: c.uncheckedCount(unchecked) });
      const items: TicketCheckItemView[] = [];
      for (const t of tickets) {
        if (t.status === "ok") continue;
        items.push({ key: t.key, status: t.status, text: c.item[t.status], where: whereText(s.target.rows, t.key) });
      }
      return {
        ...view,
        stale: ctx.dirty || s.target.version !== ctx.baseVersion ? c.stale(s.target.version) : null,
        counts,
        reason: stopped === null ? null : { code: stopped.kind, text: stoppedText(stopped) },
        empty: tickets.length === 0 ? c.empty : null,
        items,
      };
    }
  }
}
