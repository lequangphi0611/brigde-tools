import type { ReviewCandidate, SessionTimeline } from "../../../shared/timeline/session-timeline.ts";
import { buildDossier, type BuiltDossier } from "../domain/dossier-builder.ts";
import { isKnownWord } from "../domain/known-words.ts";
import { FolderNames, ProjectAccess, projectRootOf, type AccessRefusal } from "../domain/project-access.ts";
import { sessionOf } from "../domain/session-id.ts";
import type { SessionSource } from "../domain/session-source.ts";
import { SpokenCollector, cuesOf } from "../domain/spoken-collector.ts";
import { comparable } from "../domain/work-baseline.ts";
import { BuildTimelines, type BuildOptions, type BuiltTimelines } from "./build-timelines.ts";
import type { ReadSessionSource, SourceStatus } from "./read-session-source.ts";

export interface PrepareOptions extends Omit<BuildOptions, "alsoEvent" | "onLine" | "onUnread"> {
  /** Phần `segments` của `parseAllowedProject`. Trống: không session nào được soi. */
  readonly allowedProjects: ReadonlyArray<readonly string[]>;
  /** Thư mục admin thấy mà không chọn: không cho, kể cả khi thư mục chứa nó được phép. */
  readonly deniedProjects?: ReadonlyArray<readonly string[]>;
  /** Từ riêng admin khai trên máy: tên khách hàng, tên người, tên sản phẩm chưa công bố. */
  readonly privateTerms: readonly string[];
}

/** `source_not_read`: nguồn đọc dở nên không biết session có dòng ngoài dự án được phép không. `via_sdk`: do script mở, không có câu người gõ. */
export type DossierRefusal = AccessRefusal | "source_not_read" | "not_found" | "via_sdk";

export type DossierResult =
  | ({ readonly ok: true; /** Để admin nhận ra session nào; không nằm trong hồ sơ. */ readonly local: { readonly session: string; readonly startedAt: string } } & BuiltDossier)
  | { readonly ok: false; readonly reason: DossierRefusal };

export interface PreparedDossiers {
  readonly built: BuiltTimelines;
  /** Session đáng soi **và** được phép, đáng nhất đứng trước. */
  readonly candidates: readonly ReviewCandidate[];
  /** Số session được phép, và số bị loại theo lý do. */
  readonly access: { readonly allowed: number; readonly refused: Readonly<Partial<Record<DossierRefusal, number>>>; /** Vị trí thư mục đã khai mà không khớp dòng nào. */ readonly unmatched: readonly number[]; /** Số thư mục dự án không mở được. */ readonly unreadFolders: number };
  /** Mọi session của nguồn, mới nhất trước. `culprit`: đường dẫn làm nó bị loại, chữ thô, chỉ để hiện trên máy admin. `corrections`: số câu có vẻ là lời sửa hay lời nhắc; 0 khi bị loại. `assessed`: đã xong và đủ dài, nên so được. */
  readonly sessions: ReadonlyArray<{ readonly timeline: SessionTimeline; /** Thư mục dự án, chữ thô, chỉ để hiện trên máy admin. */ readonly folder: string | null; readonly refusal: DossierRefusal | null; readonly culprit: string | null; readonly corrections: number; readonly assessed: boolean }>;
  /** Dựng hồ sơ một session. Chữ chưa che nằm trong bộ nhớ tới khi đối tượng này bị bỏ. */
  dossierOf(session: string): DossierResult;
}

/** Đọc mà bỏ dở, hoặc không liệt kê hết được: không biết còn dòng nào chưa thấy. `partial` thì biết file nào hỏng nên vẫn xét từng session. */
const READ_THROUGH: ReadonlySet<SourceStatus> = new Set(["ok", "partial", "empty"]);

/** Đọc một nguồn một lần rồi dựng hồ sơ cho từng session được phép (212). Không AI, không ghi đĩa, không gửi gì. */
export class PrepareDossiers {
  private readonly timelines: BuildTimelines;

  constructor(reader: ReadSessionSource) {
    this.timelines = new BuildTimelines(reader);
  }

  async run(source: SessionSource, o: PrepareOptions): Promise<PreparedDossiers> {
    const { allowedProjects, deniedProjects, privateTerms, ...build } = o;
    const access = new ProjectAccess(allowedProjects, deniedProjects);
    const folders = new FolderNames();
    const spoken = new SpokenCollector((cwd) => access.allowsFolder(cwd));
    const branches = new Set<string>();
    const roots = new Map<string, string>();
    const built = await this.timelines.run(source, {
      ...build,
      alsoEvent: (e, c) => {
        spoken.take(e, c);
        if (e.kind === "pull_request") for (const part of /([^\s/#]+)\/([^\s/#]+)(?:\/(?:-\/)?(?:pull|merge_requests)\/|#)\d+/.exec(e.pullRequest)?.slice(1) ?? []) folders.add(part);
      },
      onLine: (line, file) => {
        access.take(line, file);
        if (line === null) return;
        const { cwd, branch } = line.header;
        if (cwd !== null) {
          folders.take(cwd, file.project);
          const session = sessionOf({ header: line.header, file: file.file });
          if (!file.subagent && !roots.has(session)) roots.set(session, projectRootOf(cwd, file.project) ?? cwd);
        }
        if (branch === null || !/[-_/]/.test(branch)) return;
        branches.add(branch);
        // `feat/login`: che cả tên nhánh, không che mọi chữ "login".
        const tail = branch.split("/").at(-1) ?? "";
        if (!isKnownWord(tail)) branches.add(tail);
      },
      onUnread: (path, project, lastWritten) => access.unread(path, project, lastWritten),
    });
    const through = READ_THROUGH.has(built.source.status);
    const known = new Map(built.timelines.map((t) => [t.session, t]));
    const refusal = (session: string): DossierRefusal | null => {
      if (allowedProjects.length === 0) return "no_project_allowed";
      if (!through) return "source_not_read";
      const timeline = known.get(session);
      if (timeline === undefined) return "not_found";
      return access.refusalOf(session) ?? (timeline.viaSdk || spoken.viaSdk(session) ? "via_sdk" : null);
    };
    const verdicts = new Map(built.timelines.map((t) => [t.session, refusal(t.session)]));
    const refused: Partial<Record<DossierRefusal, number>> = {};
    for (const r of verdicts.values()) if (r !== null) refused[r] = (refused[r] ?? 0) + 1;
    const open = [...verdicts].flatMap(([id, r]) => (r === null ? [id] : []));
    const discovered = [...folders.all(), ...[...branches].sort()];
    return {
      built,
      candidates: built.candidates.filter((c) => verdicts.get(c.session) === null),
      access: { allowed: open.length, refused, unmatched: access.unmatched(), unreadFolders: access.unreadFolders() },
      sessions: [...built.timelines]
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .map((timeline) => {
          const reason = verdicts.get(timeline.session) ?? null;
          const corrections = reason === null ? spoken.of(timeline.session).filter((x) => cuesOf(x, !timeline.startCut).length > 0).length : 0;
          return { timeline, folder: roots.get(timeline.session) ?? null, refusal: reason, culprit: reason === null ? null : access.culpritOf(timeline.session), corrections, assessed: comparable(timeline, o.today) };
        }),
      dossierOf: (session) => {
        const reason = refusal(session);
        const timeline = known.get(session);
        if (reason !== null || timeline === undefined) return { ok: false, reason: reason ?? "not_found" };
        const result = buildDossier({
          timeline,
          items: built.items,
          candidate: built.candidates.find((c) => c.session === session) ?? null,
          assessed: comparable(timeline, o.today),
          others: built.timelines.filter((t) => t.session !== session && comparable(t, o.today)),
          spoken: spoken.of(session),
          elsewhere: open.filter((id) => id !== session).flatMap((id) => spoken.of(id).filter((x) => x.by === "user")),
          names: built.local.names,
          declared: privateTerms,
          discovered,
        });
        return { ok: true, ...result, local: { session, startedAt: timeline.startedAt } };
      },
    };
  }
}
