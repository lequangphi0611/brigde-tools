import { SessionFileError, type SessionFiles } from "../../../shared/ports/session-files.port.ts";
import { LineSplitter } from "../domain/line-splitter.ts";
import { projectRootOf } from "../domain/project-access.ts";
import { childPath, type SessionSource } from "../domain/session-source.ts";
import { parseTranscriptLine } from "../domain/transcript-line.ts";
import { FILE_CALL_TIMEOUT_MS, SESSION_FILE, type ReadSessionSource } from "./read-session-source.ts";

export interface SessionProject {
  /** Thư mục dự án, viết như trong transcript. Chữ thô: chỉ ghi vào file trên máy admin. */
  readonly folder: string;
  readonly sessions: number;
  readonly lastWritten: number;
}

export interface ListedProjects {
  /** Mới dùng nhất đứng trước. */
  readonly projects: readonly SessionProject[];
  /** Số thư mục có session gần đây mà không đọc ra được dự án ở đâu. */
  readonly unknown: number;
}

/** Thư mục làm việc nằm ở vài dòng đầu; đọc quá mức này mà chưa thấy thì thử file khác. */
const HEAD_BYTES = 2 * 1024 * 1024;
const MAX_FILES_TRIED = 3;

/** Dự án nào có session gần đây (203): để admin đánh dấu thay vì tự gõ đường dẫn. Chỉ mở phần đầu của vài file mỗi dự án. */
export class ListSessionProjects {
  private readonly files: SessionFiles;
  private readonly reader: ReadSessionSource;

  constructor(files: SessionFiles, reader: ReadSessionSource) {
    this.files = files;
    this.reader = reader;
  }

  /** Lỗi của cả nguồn ném ra dưới dạng `SessionFileError`. */
  async run(source: SessionSource, o: { readonly sinceMs: number; readonly signal: AbortSignal }): Promise<ListedProjects> {
    const call = { timeoutMs: FILE_CALL_TIMEOUT_MS };
    const { dir, projects } = await this.reader.projectsDir(source, { deadline: Number.POSITIVE_INFINITY, signal: o.signal });
    const found = new Map<string, SessionProject>();
    let unknown = 0;
    for (const name of projects) {
      if (o.signal.aborted) break;
      const folder = childPath(source, dir, name);
      try {
        const recent: Array<{ readonly path: string; readonly at: number }> = [];
        for (const e of await this.files.list(folder, call)) {
          if (e.kind !== "file" || !SESSION_FILE.test(e.name)) continue;
          const path = childPath(source, folder, e.name);
          const { mtimeMs } = await this.files.info(path, call);
          if (mtimeMs >= o.sinceMs) recent.push({ path, at: mtimeMs });
        }
        if (recent.length === 0) continue;
        recent.sort((a, b) => b.at - a.at);
        const root = await this.rootOf(recent.slice(0, MAX_FILES_TRIED).map((f) => f.path), name);
        if (root === null) {
          unknown++;
          continue;
        }
        const before = found.get(root);
        found.set(root, { folder: root, sessions: (before?.sessions ?? 0) + recent.length, lastWritten: Math.max(before?.lastWritten ?? 0, recent[0]?.at ?? 0) });
      } catch (e) {
        if (!(e instanceof SessionFileError) || e.code === "timeout") throw e;
        unknown++;
      }
    }
    return { projects: [...found.values()].sort((a, b) => b.lastWritten - a.lastWritten || (a.folder < b.folder ? -1 : 1)), unknown };
  }

  private async rootOf(files: readonly string[], project: string): Promise<string | null> {
    let fallback: string | null = null;
    for (const file of files) {
      const cwd = await this.cwdOf(file);
      if (cwd === null) continue;
      const root = projectRootOf(cwd, project);
      if (root !== null) return root;
      fallback ??= cwd;
    }
    return fallback;
  }

  private async cwdOf(file: string): Promise<string | null> {
    const lines = new LineSplitter();
    let read = 0;
    for await (const chunk of this.files.read(file, { timeoutMs: FILE_CALL_TIMEOUT_MS })) {
      read += chunk.length;
      for (const l of lines.push(chunk)) {
        if (l.kind === "too_long") continue;
        const parsed = parseTranscriptLine(l.text, false);
        if (parsed.kind !== "bad_json" && parsed.header.cwd !== null) return parsed.header.cwd;
      }
      if (read >= HEAD_BYTES) return null;
    }
    return null;
  }
}
