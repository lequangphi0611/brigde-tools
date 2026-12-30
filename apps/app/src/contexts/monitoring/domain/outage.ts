import type { ExternalService } from "../../../shared/ports/external-calls.port.ts";
import type { AppError, ErrorEvent } from "./app-error.ts";

/** Sự cố hệ ngoài (225): các lỗi hệ ngoài gần nhau của cùng một hệ, có từ hai người gặp hoặc kéo dài. Giờ là ISO UTC. */
export interface Outage {
  readonly service: ExternalService;
  /** Lần hỏng đầu và lần hỏng cuối. */
  readonly from: string;
  readonly to: string;
  /** Hai giờ đó tính bằng ms, để so hàng trăm nghìn dòng lỗi mà không phải đọc lại chuỗi. */
  readonly fromMs: number;
  readonly toMs: number;
  /** Lần hỏng cuối còn quá gần để coi là đã hết. Không ai gọi thì app không biết hệ ngoài đã ổn hay chưa. */
  readonly ongoing: boolean;
  readonly failures: number;
  readonly codes: readonly { readonly code: string; readonly count: number }[];
  /** Tool đã gặp lỗi của sự cố này. */
  readonly tools: ReadonlySet<string>;
  /** Người gặp lỗi hệ ngoài; việc nền của app không có tên. */
  readonly userIds: ReadonlySet<number>;
  /** Trong `failures`, số lần của việc nền. */
  readonly unattributed: number;
}

const MINUTE_MS = 60_000;
/** Kéo dài từ ngần này thì là sự cố dù chỉ một người gặp. */
export const OUTAGE_MIN_MS = 5 * MINUTE_MS;
/** Từ ngần này người gặp thì là sự cố dù chỉ một lúc; việc nền của app tính là một người. */
export const OUTAGE_MIN_PEOPLE = 2;
/** Lỗi thao tác nói rõ là của hệ đang có sự cố thì được tính rộng thêm ngần này ở hai đầu. */
export const OUTAGE_MARGIN_MS = 15 * MINUTE_MS;

/**
 * Khoảng nối: hai lỗi của một hệ cách nhau không quá ngần này thì cùng một đợt. Phải dài hơn nhịp app tự gọi lại hệ đó khi không ai bấm gì:
 * GitHub theo chu kỳ quét (tính từ lúc vòng trước xong, nên cộng thêm thời gian quét); lời nhắc log giờ gọi Jira và job dịch chờ key đều 30 phút.
 */
export const outageGapsMs = (pollIntervalMin: number): Readonly<Record<ExternalService, number>> => ({
  github: (pollIntervalMin + 15) * MINUTE_MS,
  jira: 35 * MINUTE_MS,
  ai: 35 * MINUTE_MS,
  slack: 15 * MINUTE_MS,
});

/** Mã thao tác không mang tên hệ ở đầu nhưng chỉ nói về một hệ (nơi phát: `translate-errors.ts`, `log-draft-batch.ts`, `memo-errors.ts`). */
const SERVICE_OF_CODE: Readonly<Record<string, ExternalService>> = {
  translate_failed: "ai",
  identity_check_failed: "jira",
  worklog_refused: "jira",
  needs_reentry: "jira",
  memo_failed: "slack",
};
const SERVICE_PREFIX = /^(github|jira|slack|ai)_/;

/** Hệ ngoài mà mã lỗi nói tới; `null` khi mã không nói về hệ nào (`invalid_input`). */
export function serviceOfCode(code: string): ExternalService | null {
  const base = code.split(":", 1)[0]!;
  return (SERVICE_PREFIX.exec(base)?.[1] as ExternalService | undefined) ?? (Object.hasOwn(SERVICE_OF_CODE, base) ? SERVICE_OF_CODE[base]! : null);
}

/** Một board không còn trên GitHub: lượt quét nào cũng gặp lại, mà GitHub không hỏng. Các lý do khác (kể cả tài khoản chung bị từ chối) hỏng với mọi board. */
const BOARD_GONE = "github_failed:project_not_found";

/** Hệ ngoài hỏng của một lỗi `external`; `null` với loại khác. */
export const failedServiceOf = (e: Pick<AppError, "kind" | "code">): ExternalService | null => (e.kind === "external" ? serviceOfCode(e.code) : null);

/** Ghép các lỗi hệ ngoài thành sự cố, bắt đầu muộn nhất trước. `events` theo thứ tự bất kỳ. */
export function outagesOf(events: readonly ErrorEvent[], gapsMs: Readonly<Record<ExternalService, number>>, now: Date): Outage[] {
  const byService = new Map<ExternalService, ErrorEvent[]>();
  for (const e of events) {
    const service = failedServiceOf(e);
    if (service === null || e.code === BOARD_GONE) continue;
    const list = byService.get(service);
    if (list) list.push(e);
    else byService.set(service, [e]);
  }
  const outages: Outage[] = [];
  for (const [service, failures] of byService) {
    const gap = gapsMs[service];
    failures.sort((a, b) => (a.firstAt < b.firstAt ? -1 : a.firstAt > b.firstAt ? 1 : 0));
    let run: ErrorEvent[] = [];
    let runEnd = "";
    const close = (): void => {
      const outage = run.length > 0 ? outageOf(service, run, runEnd, now.getTime() - Date.parse(runEnd) <= gap) : null;
      if (outage) outages.push(outage);
    };
    for (const e of failures) {
      if (run.length > 0 && Date.parse(e.firstAt) - Date.parse(runEnd) > gap) {
        close();
        run = [];
        runEnd = "";
      }
      run.push(e);
      if (e.lastAt > runEnd) runEnd = e.lastAt;
    }
    close();
  }
  return outages.sort((a, b) => (a.from > b.from ? -1 : a.from < b.from ? 1 : a.service < b.service ? -1 : 1));
}

function outageOf(service: ExternalService, run: readonly ErrorEvent[], to: string, ongoing: boolean): Outage | null {
  const from = run[0]!.firstAt;
  const [fromMs, toMs] = [Date.parse(from), Date.parse(to)];
  if (new Set(run.map((e) => e.userId)).size < OUTAGE_MIN_PEOPLE && toMs - fromMs < OUTAGE_MIN_MS) return null;
  const codes = new Map<string, number>();
  for (const e of run) codes.set(e.code, (codes.get(e.code) ?? 0) + e.count);
  return {
    service, from, to, fromMs, toMs, ongoing,
    failures: run.reduce((n, e) => n + e.count, 0),
    codes: [...codes].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || (a.code < b.code ? -1 : 1)),
    tools: new Set(run.map((e) => e.tool)),
    userIds: new Set(run.flatMap((e) => (e.userId === null ? [] : [e.userId]))),
    unattributed: run.reduce((n, e) => n + (e.userId === null ? e.count : 0), 0),
  };
}

/**
 * Sự cố mà lỗi này nằm trong; `null` khi không. Lỗi hệ ngoài: sự cố nó góp vào. Lỗi thao tác: chỉ khi cả lần đầu lẫn lần cuối nằm trong khoảng của sự
 * cố, vì lỗi có từ trước hay còn kéo dài sau đó là vấn đề riêng. Mã nói về một hệ thì so với hệ đó và được nới; mã khác thì so theo tool, không nới.
 * Lỗi của app và trang web hỏng không bao giờ do hệ ngoài.
 */
export function outageDuring(e: ErrorEvent, outages: readonly Outage[]): Outage | null {
  if (e.kind !== "input" && e.kind !== "external") return null;
  if (e.kind === "external" && e.code === BOARD_GONE) return null;
  const service = serviceOfCode(e.code);
  const margin = e.kind === "input" && service !== null ? OUTAGE_MARGIN_MS : 0;
  const [first, last] = [Date.parse(e.firstAt), Date.parse(e.lastAt)];
  let found: Outage | null = null;
  for (const o of outages) {
    if (service === null ? !o.tools.has(e.tool) : o.service !== service) continue;
    if (first < o.fromMs - margin || last > o.toMs + margin) continue;
    if (found === null || o.failures > found.failures) found = o;
  }
  return found;
}
