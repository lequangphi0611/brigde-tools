import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { ErrorReporter } from "../../../shared/ports/error-reporter.port.ts";
import type { ExternalService } from "../../../shared/ports/external-calls.port.ts";
import type { MachineReading } from "../../../shared/ports/machine-probe.port.ts";
import type { SettingStore } from "../../../shared/ports/setting-store.port.ts";
import { vnDateOf, vnTimeOf } from "../../../shared/vn-date.ts";
import { CORRUPT_DATABASE, isNoticeDue } from "../domain/attention.ts";
import { backupItemOf, diskItemOf, serviceItemsOf, type SevereCandidate } from "./attention.ts";
import { checkFailedLine, noticeFailedLine, noticeShownLine } from "./attention-line.ts";
import type { BackupHealth } from "./backup-health.port.ts";
import type { MachineNotice, MachineNotifier } from "./machine-notifier.port.ts";
import type { GetSpeedOverview, SpeedOverview } from "./speed-overview.ts";

export const SEVERE_NOTICES_SETTING_KEY = "monitoring.severeNotices";
/** Trang mở ra khi bấm thông báo (màn hình của 227f). */
export const ATTENTION_PAGE_PATH = "/admin/attention";
/** Gửi hỏng thì chờ chừng này rồi mới thử lại. */
export const NOTICE_RETRY_MS = 60 * 60_000;
/** Dấu cũ hơn chừng này không còn ngăn gì, bỏ khỏi chỗ lưu. */
const FORGET_AFTER_MS = 3 * 24 * 60 * 60_000;

const SERVICE_NAMES: Readonly<Record<ExternalService, string>> = { github: "GitHub", jira: "Jira", slack: "Slack", ai: "AI" };

/** Mỗi việc báo một lần mỗi ngày. Dữ liệu gốc hỏng là việc riêng: sáng đã báo sao lưu lỗi vì lý do khác thì vẫn phải báo. */
const noticeKeyOf = (item: SevereCandidate): string => (item.kind === "backup" && item.reason === CORRUPT_DATABASE ? "backup:corrupt" : item.id);

function whenOf(iso: string, now: Date): string {
  const at = new Date(iso);
  const day = vnDateOf(at);
  return day === vnDateOf(now) ? vnTimeOf(at) : `${vnTimeOf(at)} ngày ${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;
}

const gigabytes = (bytes: number): string => (Math.floor((bytes / 1024 ** 3) * 10) / 10).toFixed(1).replace(".", ",");

function describe(item: SevereCandidate, now: Date): { readonly title: string; readonly body: string } {
  switch (item.kind) {
    case "service": {
      const name = SERVICE_NAMES[item.service];
      const outage = item.outage!; // việc nặng của hệ ngoài luôn có sự cố
      const people = outage.people.length;
      return { title: `${name} lỗi từ ${whenOf(outage.from, now)}`, body: `${people > 0 ? `${people} người bị ảnh hưởng` : "Việc chạy nền của app bị ảnh hưởng"}, lần lỗi gần nhất lúc ${whenOf(outage.to, now)}.` };
    }
    case "disk":
      return { title: `Ổ đĩa của máy chạy app chỉ còn ${gigabytes(item.freeBytes)} GB`, body: "Hết chỗ thì app không lưu và không sao lưu được dữ liệu." };
    case "backup": {
      const lastGood = item.lastGoodAt === null ? "Chưa có bản sao lưu nào dùng được." : `Bản sao lưu tốt gần nhất: ${whenOf(item.lastGoodAt, now)}.`;
      return { title: item.reason === CORRUPT_DATABASE ? "Dữ liệu của app có thể đã hỏng" : "Sao lưu dữ liệu bị lỗi", body: lastGood };
    }
  }
}

/** Một thông báo cho mọi việc. Không bao giờ có tên người: màn hình của máy chạy app có thể ai cũng thấy. */
function noticeOf(items: readonly SevereCandidate[], now: Date): MachineNotice {
  const parts = items.map((i) => describe(i, now));
  return parts.length === 1 ? { ...parts[0]!, path: ATTENTION_PAGE_PATH } : { title: `${parts.length} việc cần xử lý ngay`, body: `${parts.map((p) => p.title).join(". ")}.`, path: ATTENTION_PAGE_PATH };
}

export interface NotifySevereDeps {
  readonly speed: Pick<GetSpeedOverview, "execute">;
  readonly backup: BackupHealth;
  readonly notifier: MachineNotifier;
  readonly settings: SettingStore;
  readonly errors: ErrorReporter;
  readonly clock: Clock;
  readonly log: (line: string) => void;
}

/**
 * Báo việc nặng trên máy chạy app (227): chạy sau mỗi nhịp đo (`MeasureMachine`). Ba nguồn (hệ ngoài, ổ đĩa, sao lưu) xét riêng, vì lúc DB hỏng hay ổ đĩa
 * đầy chính là lúc cần báo. Dấu đã báo ghi **sau** khi gửi được: app Windows bị dừng cứng (ADR-0026), ghi trước thì có thể mất báo cả ngày. Không ném.
 */
export class NotifySevere {
  /** Giờ báo gần nhất (ISO UTC) của từng việc; giữ cả ở đây vì DB có thể không ghi được. */
  private readonly told = new Map<string, string>();
  private readonly retryAt = new Map<string, number>();
  private readonly failing = new Set<string>();
  private sending = false;

  constructor(private readonly deps: NotifySevereDeps) {}

  /** Một lượt xét. `reading` là số vừa đọc của máy; vắng thì lấy số đã lưu. Trả số việc vừa báo được. */
  async run(reading: Pick<MachineReading, "diskFreeBytes" | "diskTotalBytes"> | null = null): Promise<number> {
    if (this.sending) return 0;
    this.sending = true;
    try {
      const now = this.deps.clock.now();
      const stored = this.stored();
      const due = this.severeNow(reading, now).filter((i) => this.isDue(noticeKeyOf(i), stored, now));
      if (due.length === 0) return 0;
      return await this.send(due, now);
    } catch {
      return 0;
    } finally {
      this.sending = false;
    }
  }

  /** Quên mọi thứ trong bộ nhớ, như app vừa chạy lại (harness). */
  restart(): void {
    this.told.clear();
    this.retryAt.clear();
    this.failing.clear();
  }

  private severeNow(reading: Pick<MachineReading, "diskFreeBytes" | "diskTotalBytes"> | null, now: Date): SevereCandidate[] {
    const speed = this.reading("measures", (): SpeedOverview => this.deps.speed.execute());
    const failure = this.reading("backup", () => this.deps.backup.failure());
    const disk = reading !== null && reading.diskFreeBytes !== null ? reading : (speed?.machine.recent ?? null);
    const items = [...(speed === null ? [] : serviceItemsOf(speed)), disk === null ? null : diskItemOf(disk.diskFreeBytes, disk.diskTotalBytes), backupItemOf(failure, now)];
    return items.filter((i): i is SevereCandidate => i !== null && i.level === "now");
  }

  /** Đọc một nguồn; hỏng thì `null`, và in một dòng cho cả chuỗi hỏng liên tiếp. */
  private reading<T>(source: string, read: () => T): T | null {
    try {
      const value = read();
      this.failing.delete(source);
      return value;
    } catch {
      if (!this.failing.has(source)) this.line(checkFailedLine(source));
      this.failing.add(source);
      return null;
    }
  }

  private isDue(key: string, stored: ReadonlyMap<string, string>, now: Date): boolean {
    const retryAt = this.retryAt.get(key);
    const wait = retryAt === undefined ? 0 : retryAt - now.getTime();
    if (wait > 0 && wait <= NOTICE_RETRY_MS) return false;
    return isNoticeDue(this.told.get(key) ?? stored.get(key) ?? null, now);
  }

  private async send(due: readonly SevereCandidate[], now: Date): Promise<number> {
    const keys = due.map(noticeKeyOf);
    const result = await this.deps.notifier.show(noticeOf(due, now));
    if (result.kind === "failed") {
      for (const key of keys) this.retryAt.set(key, now.getTime() + NOTICE_RETRY_MS);
      this.deps.errors.report({ kind: "system", tool: "app", code: "notice_failed", detail: result.reason, source: "attention", userId: null });
      this.line(noticeFailedLine(result.reason));
      return 0;
    }
    for (const key of keys) {
      this.told.set(key, now.toISOString());
      this.retryAt.delete(key);
    }
    if (result.kind === "unsupported") {
      this.line(noticeFailedLine("unsupported_platform")); // coi như đã báo tới ngày mai, nhưng chỉ trong bộ nhớ
      return 0;
    }
    this.store(keys, now);
    this.line(noticeShownLine(due.length));
    return due.length;
  }

  private stored(): Map<string, string> {
    try {
      const raw: unknown = JSON.parse(this.deps.settings.get(SEVERE_NOTICES_SETTING_KEY) ?? "{}");
      const entries = typeof raw === "object" && raw !== null ? Object.entries(raw) : [];
      return new Map(entries.filter((e): e is [string, string] => typeof e[1] === "string" && !Number.isNaN(Date.parse(e[1]))));
    } catch {
      return new Map();
    }
  }

  private store(keys: readonly string[], now: Date): void {
    const kept = [...this.stored()].filter(([, at]) => now.getTime() - Date.parse(at) < FORGET_AFTER_MS);
    const next = new Map([...kept, ...keys.map((key): [string, string] => [key, now.toISOString()])]);
    try {
      this.deps.settings.set(SEVERE_NOTICES_SETTING_KEY, JSON.stringify(Object.fromEntries(next)));
    } catch {
      // DB hỏng hoặc app đang tắt: còn dấu trong bộ nhớ, tệ nhất là báo trùng một lần sau khi chạy lại
    }
  }

  private line(text: string): void {
    try {
      this.deps.log(text);
    } catch {
      // ghi log hỏng không được chặn việc báo
    }
  }
}
