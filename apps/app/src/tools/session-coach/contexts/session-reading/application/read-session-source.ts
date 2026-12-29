import { SessionFileError, type SessionFileCallOptions, type SessionFileErrorCode, type SessionFiles } from "../../../shared/ports/session-files.port.ts";
import { LineSplitter, MAX_LINE_BYTES, type SplitLine } from "../domain/line-splitter.ts";
import { childPath, type SessionSource } from "../domain/session-source.ts";
import { SourceTally, type TallyReport } from "../domain/source-tally.ts";
import { parseTranscriptLine, type LineHeader, type MessageSide, type SessionEvent } from "../domain/transcript-line.ts";

/** Hạn một thao tác file (200 D-7). */
export const FILE_CALL_TIMEOUT_MS = 60_000;

/**
 * `unrecognized`: có dòng nhưng không nhận ra dòng hội thoại nào (định dạng đổi), không được hiểu là "0 session"; đứng trên `partial`.
 * `partial`: có file không đọc được. `empty`: không có file transcript nào trong khoảng ngày.
 */
export type SourceStatus = "ok" | "partial" | "empty" | "unrecognized" | "deadline" | "aborted" | SessionFileErrorCode;

export interface SourceReport extends TallyReport {
  readonly status: SourceStatus;
  readonly listMs: number;
  readonly readMs: number;
  readonly bytes: number;
  readonly files: {
    readonly sessions: number;
    readonly subagents: number;
    /** File không sửa từ trước khoảng ngày, không mở. */
    readonly old: number;
    /** Bản cũ Claude Code gạt ra (`*.orphaned-*.jsonl`), không đọc. */
    readonly orphaned: number;
    readonly other: number;
    readonly links: number;
    readonly failed: Readonly<Partial<Record<SessionFileErrorCode, number>>>;
  };
}

export interface EventContext {
  readonly header: LineHeader;
  readonly subagent: boolean;
  /** Tên thư mục dự án và đường dẫn file: có tên thư mục làm việc của người dùng, chỉ ở bộ nhớ. */
  readonly project: string;
  readonly file: string;
  /** Vị trí byte ngay sau dòng, trong file của nó. */
  readonly endOffset: number;
}

export interface ReadOptions {
  /** Epoch ms: bỏ dòng và file cũ hơn mốc này. */
  readonly sinceMs: number;
  /** Mốc của `now()`; quá mốc thì dừng với `deadline`. */
  readonly deadline: number;
  readonly signal: AbortSignal;
  /** Từng sự kiện đã nhận ra, theo thứ tự trong file, không gồm dòng chép. Mang chữ thô: không log, không lưu. */
  readonly onEvent?: (event: SessionEvent, context: EventContext) => void;
  /** Mọi dòng hội thoại được tính, kể cả dòng không có sự kiện nào (Claude nói hoặc nghĩ); gọi trước `onEvent` của dòng đó. */
  readonly onMessage?: (from: MessageSide, context: EventContext) => void;
  /** Dòng hội thoại cũ hơn `sinceMs`: chỉ để biết file này còn phần trước không đọc. */
  readonly onOlderMessage?: (context: EventContext) => void;
  /** Mọi dòng của mọi file được mở, kể cả dòng cũ, dòng chép, dòng phụ; `null` khi dòng không đọc được. Để biết session đã ở những dự án nào. */
  readonly onLine?: (line: SeenLine | null, file: SourceFile) => void;
  /** File hay thư mục không được đọc: quá cũ, lỗi, là liên kết, bản bị gạt ra. `project` là `null` khi đó là cả một thư mục dự án; `lastWritten` chỉ có khi bỏ vì cũ. */
  readonly onUnread?: (path: string, project: string | null, lastWritten: number | null) => void;
  readonly onProgress?: (done: number, total: number) => void;
}

export interface SourceFile {
  readonly project: string;
  readonly file: string;
  readonly subagent: boolean;
}

export interface SeenLine {
  readonly header: LineHeader;
  /** Dòng hội thoại, hoặc dòng phụ mang câu người gõ (prompt xếp hàng, lệnh `/…`). */
  readonly spoken: boolean;
  /** Đọc được JSON nhưng không hiểu nội dung. */
  readonly broken: boolean;
  readonly events: readonly SessionEvent[];
  readonly files: readonly string[];
}

class Halt extends Error {
  readonly status: "deadline" | "aborted";
  constructor(status: "deadline" | "aborted") {
    super(status);
    this.status = status;
  }
}

interface FoundFile {
  readonly path: string;
  readonly project: string;
  readonly subagent: boolean;
}

/** Đọc một nguồn session từ đầu tới cuối (200). Chỉ đọc; không giữ chữ nào sau khi trả về. */
export class ReadSessionSource {
  private readonly files: SessionFiles;
  /** Mốc ms đơn điệu. */
  private readonly now: () => number;
  private readonly maxLineBytes: number;

  constructor(files: SessionFiles, now: () => number, maxLineBytes: number = MAX_LINE_BYTES) {
    this.files = files;
    this.now = now;
    this.maxLineBytes = maxLineBytes;
  }

  async run(source: SessionSource, o: ReadOptions): Promise<SourceReport> {
    const tally = new SourceTally(o.sinceMs);
    const started = this.now();
    const count = { sessions: 0, subagents: 0, old: 0, orphaned: 0, other: 0, links: 0 };
    const failed: Partial<Record<SessionFileErrorCode, number>> = {};
    let listMs: number | null = null;
    let bytes = 0;
    const done = (status: SourceStatus): SourceReport => {
      const end = this.now();
      const t = tally.report();
      return { ...t, status, bytes, listMs: Math.round(listMs ?? end - started), readMs: Math.round(listMs === null ? 0 : end - started - listMs), files: { ...count, failed } };
    };
    try {
      const found = await this.find(source, o, count, failed);
      listMs = this.now() - started;
      for (const [i, file] of found.entries()) {
        o.onProgress?.(i, found.length);
        try {
          const info = await this.files.info(file.path, this.call(o));
          if (info.mtimeMs < o.sinceMs) {
            count.old++;
            o.onUnread?.(file.path, file.project, info.mtimeMs);
            continue;
          }
          if (file.subagent) count.subagents++;
          else count.sessions++;
          await this.readFile(file, o, tally, (n) => void (bytes += n));
        } catch (e) {
          if (!(e instanceof SessionFileError)) throw e;
          failed[e.code] = (failed[e.code] ?? 0) + 1;
          o.onUnread?.(file.path, file.project, null);
          // Hệ file không trả lời: các file sau cũng sẽ treo như vậy.
          if (e.code === "timeout") return done(this.haltStatus(o) ?? "timeout");
        }
      }
    } catch (e) {
      if (e instanceof Halt) return done(e.status);
      if (e instanceof SessionFileError) return done((e.code === "timeout" ? this.haltStatus(o) : null) ?? e.code);
      throw e;
    }
    const report = done("ok");
    if (report.unrecognized) return { ...report, status: "unrecognized" };
    if (Object.keys(failed).length > 0) return { ...report, status: "partial" };
    if (count.sessions + count.subagents === 0) return { ...report, status: "empty" };
    return report;
  }

  /** Thư mục chứa các dự án: chính nguồn, hoặc `projects` bên trong khi người dùng khai thư mục cấu hình. */
  async projectsDir(source: SessionSource, o: Pick<ReadOptions, "deadline" | "signal">): Promise<{ readonly dir: string; readonly projects: readonly string[]; readonly links: number; readonly linked: readonly string[] }> {
    let dir = source.path;
    let entries = await this.files.list(dir, this.call(o));
    if (entries.some((e) => e.kind === "directory" && e.name === "projects")) {
      dir = childPath(source, dir, "projects");
      entries = await this.files.list(dir, this.call(o));
    }
    const linked = entries.filter((e) => e.kind === "link").map((e) => e.name);
    return { dir, linked, projects: entries.filter((e) => e.kind === "directory").map((e) => e.name), links: linked.length };
  }

  private async find(source: SessionSource, o: ReadOptions, count: { orphaned: number; other: number; links: number }, failed: Partial<Record<SessionFileErrorCode, number>>): Promise<FoundFile[]> {
    const found: FoundFile[] = [];
    const root = await this.projectsDir(source, o);
    count.links += root.links;
    for (const name of root.linked) o.onUnread?.(childPath(source, root.dir, name), null, null);
    // Thư mục con hỏng chỉ tính cho chính nó; hết giờ thì dừng cả nguồn.
    const listed = async (dir: string, project: string | null) => {
      try {
        return await this.files.list(dir, this.call(o));
      } catch (e) {
        if (!(e instanceof SessionFileError) || e.code === "timeout") throw e;
        failed[e.code] = (failed[e.code] ?? 0) + 1;
        o.onUnread?.(dir, project, null);
        return [];
      }
    };
    const subagents = async (project: string, dir: string, depth: number): Promise<void> => {
      for (const e of await listed(dir, project)) {
        const path = childPath(source, dir, e.name);
        if (e.kind === "link") {
          count.links++;
          o.onUnread?.(path, project, null);
        } else if (e.kind === "directory") {
          if (depth < MAX_SUBAGENT_DEPTH) await subagents(project, path, depth + 1);
          else o.onUnread?.(path, project, null);
        } else if (e.kind === "file" && e.name.endsWith(".jsonl")) {
          if (e.name.startsWith("agent-")) found.push({ path, project, subagent: true });
          else count.other++;
        }
      }
    };
    for (const project of root.projects) {
      o.onProgress?.(0, found.length);
      const dir = childPath(source, root.dir, project);
      for (const e of await listed(dir, null)) {
        const path = childPath(source, dir, e.name);
        if (e.kind === "link") {
          count.links++;
          o.onUnread?.(path, project, null);
        } else if (e.kind === "file" && e.name.endsWith(".jsonl")) {
          if (e.name.includes(".orphaned-")) {
            count.orphaned++;
            o.onUnread?.(path, project, null);
          }
          else if (SESSION_FILE.test(e.name)) found.push({ path, project, subagent: false });
          else if (e.name.startsWith("agent-")) found.push({ path, project, subagent: true });
          else count.other++;
        } else if (e.kind === "directory" && SESSION_DIR.test(e.name)) {
          const inner = (await listed(path, project)).find((x) => x.name === "subagents");
          if (inner?.kind === "link") {
            count.links++;
            o.onUnread?.(path, project, null);
          } else if (inner?.kind === "directory") await subagents(project, childPath(source, path, "subagents"), 0);
        }
      }
    }
    // File chính trước: subagent có chép dòng của phiên cha thì dòng ở file chính mới là dòng được tính.
    return [...found.filter((f) => !f.subagent), ...found.filter((f) => f.subagent)];
  }

  private async readFile(file: FoundFile, o: ReadOptions, tally: SourceTally, onBytes: (n: number) => void): Promise<void> {
    const lines = new LineSplitter(this.maxLineBytes);
    tally.beginFile(file.subagent);
    const seen: SourceFile = { project: file.project, file: file.path, subagent: file.subagent };
    const take = (l: SplitLine): void => {
      if (l.kind === "too_long") {
        o.onLine?.(null, seen);
        return tally.tooLong();
      }
      if (l.text.trim() === "") return;
      this.record(l.text, l.endOffset, file, o, tally);
    };
    try {
      for await (const chunk of this.files.read(file.path, this.call(o))) {
        onBytes(chunk.length);
        for (const l of lines.push(chunk)) take(l);
        this.check(o);
      }
      const tail = lines.tail();
      // Session đang ghi dở: dòng cuối chưa trọn thì để lần sau, không phải dòng hỏng.
      if (tail?.kind === "line" && tail.text.trim() !== "" && !isCompleteJson(tail.text)) {
        o.onLine?.(null, seen);
        tally.partialTail();
      } else if (tail !== null) take(tail);
    } finally {
      tally.endFile();
    }
  }

  private record(text: string, endOffset: number, file: FoundFile, o: ReadOptions, tally: SourceTally): void {
    const parsed = parseTranscriptLine(text, file.subagent);
    if (o.onLine !== undefined) {
      const events = parsed.kind === "message" || parsed.kind === "metadata" ? parsed.events : [];
      // Dòng gắn PR là của Claude Code, không mang câu nào của ai: thiếu thư mục cũng không sao.
      const spoken = parsed.kind === "message" || parsed.kind === "bad_shape" || events.some((e) => e.kind === "prompt" || e.kind === "slash_command");
      const files = parsed.kind === "metadata" ? (parsed.files ?? []) : [];
      o.onLine(parsed.kind === "bad_json" ? null : { header: parsed.header, spoken, broken: parsed.kind === "bad_shape", events, files }, { project: file.project, file: file.path, subagent: file.subagent });
    }
    const r = tally.add(parsed);
    if (!r.counted) {
      if (o.onOlderMessage !== undefined && parsed.kind === "message" && parsed.header.at !== null && parsed.header.at < o.sinceMs) {
        o.onOlderMessage({ header: parsed.header, subagent: file.subagent, project: file.project, file: file.path, endOffset });
      }
      return;
    }
    const context: EventContext = { header: r.header, subagent: file.subagent, project: file.project, file: file.path, endOffset };
    if (parsed.kind === "message") o.onMessage?.(parsed.from, context);
    for (const e of r.events) o.onEvent?.(e, context);
  }

  private haltStatus(o: Pick<ReadOptions, "deadline" | "signal">): "deadline" | "aborted" | null {
    return o.signal.aborted ? "aborted" : this.now() >= o.deadline ? "deadline" : null;
  }

  private check(o: Pick<ReadOptions, "deadline" | "signal">): void {
    const halted = this.haltStatus(o);
    if (halted !== null) throw new Halt(halted);
  }

  private call(o: Pick<ReadOptions, "deadline" | "signal">): SessionFileCallOptions {
    this.check(o);
    return { timeoutMs: Math.max(1, Math.min(FILE_CALL_TIMEOUT_MS, o.deadline - this.now())) };
  }
}

const MAX_SUBAGENT_DEPTH = 4;
/** Thư mục đi kèm một session mang tên là id của session; `memory/` và thư mục khác không chứa transcript. */
const SESSION_DIR = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** Tên file là id của session. File `.jsonl` khác không phải transcript: không mở, chỉ đếm ở `other`. */
export const SESSION_FILE = /^[0-9a-f]{8}-[0-9a-f-]{27}\.jsonl$/i;

function isCompleteJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
