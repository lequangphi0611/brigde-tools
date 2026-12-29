import { ListSessionProjects, type SessionProject } from "../../contexts/session-reading/application/list-projects.ts";
import { FILE_CALL_TIMEOUT_MS, ReadSessionSource } from "../../contexts/session-reading/application/read-session-source.ts";
import { parseAllowedProject } from "../../contexts/session-reading/domain/project-access.ts";
import { parseSessionSource, type SessionSource } from "../../contexts/session-reading/domain/session-source.ts";
import type { DistroStatus } from "../../shared/ports/distro-status.port.ts";
import { SessionFileError, type SessionFiles } from "../../shared/ports/session-files.port.ts";
import type { SetupContent, SetupProject } from "./setup-file.ts";

export interface FindOptions {
  readonly platform: string;
  /** Thư mục người dùng đang chạy lệnh. */
  readonly home: string;
  /** `CLAUDE_CONFIG_DIR` khi có đặt. */
  readonly configDir: string | null;
  readonly sinceMs: number;
  readonly signal: AbortSignal;
  readonly now: () => number;
}

export interface FoundSetup {
  readonly content: SetupContent;
  /** Chỉ số đếm, in được ra màn hình. */
  readonly counts: { readonly sources: number; readonly projects: number; readonly unknown: number; readonly stopped: number; readonly failed: number };
}

/** Distro của phần mềm container, không ai chạy Claude Code trong đó. */
const NOT_A_HOME = /^(?:docker-desktop(?:-data)?|rancher-desktop(?:-data)?|podman-.*)$/i;
const MAX_HOMES = 20;
const CLAUDE = ".claude/projects";

/** Tìm thư mục session trên máy này (203 AC-1). Distro đang tắt thì không mở, vì xem thư mục trong đó sẽ làm nó chạy lên. */
export async function findSetup(files: SessionFiles, distros: DistroStatus, o: FindOptions): Promise<FoundSetup> {
  const reader = new ReadSessionSource(files, o.now);
  const lister = new ListSessionProjects(files, reader);
  const notes: string[] = [];
  let [stopped, failed, unknown] = [0, 0, 0];
  const sources: SessionSource[] = [];
  const projects: SessionProject[] = [];
  const names = async (dir: string): Promise<readonly string[]> => {
    try {
      return (await files.list(dir, { timeoutMs: FILE_CALL_TIMEOUT_MS })).filter((e) => e.kind === "directory").map((e) => e.name);
    } catch (e) {
      if (e instanceof SessionFileError) return [];
      throw e;
    }
  };
  /** Trả `false` khi không có thư mục session ở đó. */
  const look = async (path: string, quiet = false): Promise<void> => {
    const parsed = parseSessionSource(path, o.platform);
    if (!parsed.ok || sources.some((s) => s.path === parsed.source.path)) return;
    try {
      const found = await lister.run(parsed.source, { sinceMs: o.sinceMs, signal: o.signal });
      sources.push(parsed.source);
      projects.push(...found.projects);
      unknown += found.unknown;
    } catch (e) {
      if (!(e instanceof SessionFileError)) throw e;
      // `/root` của distro thường không cho người dùng thường xem: không phải lỗi của họ.
      if (e.code !== "not_found" && !quiet) failed++;
    }
  };

  if (o.configDir !== null) await look(`${o.configDir.replace(/[\\/]+$/, "")}/projects`);
  await look(`${o.home}/${CLAUDE}`);
  if (o.platform === "win32") {
    for (const d of (await distros.installed()) ?? []) {
      if (o.signal.aborted) break;
      if (NOT_A_HOME.test(d.name) || !/^[A-Za-z0-9._-]{1,64}$/.test(d.name)) continue;
      if (!d.running) {
        stopped++;
        notes.push(`Distro ${d.name} đang tắt nên chưa xem. Mở nó rồi chạy: pnpm -s session-review --setup`);
        continue;
      }
      const root = `//wsl.localhost/${d.name}`;
      for (const user of (await names(`${root}/home`)).slice(0, MAX_HOMES)) await look(`${root}/home/${user}/${CLAUDE}`);
      await look(`${root}/root/${CLAUDE}`, true);
    }
  }
  const day = (ms: number): string => new Date(ms).toLocaleDateString("vi-VN");
  const byFolder = new Map<string, SessionProject>();
  for (const p of projects) {
    const before = byFolder.get(p.folder);
    byFolder.set(p.folder, before === undefined ? p : { ...p, sessions: p.sessions + before.sessions, lastWritten: Math.max(p.lastWritten, before.lastWritten) });
  }
  // Mở Claude Code ngay ở thư mục người dùng thì đó không phải một dự án, và chọn nó là chọn cả máy.
  const listed = [...byFolder.values()].filter((p) => parseAllowedProject(p.folder).ok).sort((a, b) => b.lastWritten - a.lastWritten).map((p): SetupProject => ({ on: false, path: p.folder, about: `${p.sessions} session, mới nhất ${day(p.lastWritten)}` }));
  if (unknown > 0) notes.push(`Có ${unknown} thư mục session không đọc ra được là dự án nào.`);
  return {
    content: { sources: sources.map((s) => ({ on: true, path: s.path.replaceAll("\\", "/") })), projects: listed, terms: [], notes },
    counts: { sources: sources.length, projects: listed.length, unknown, stopped, failed },
  };
}
