import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { WHATS_NEW_EXEMPT_STORIES, doneStoriesIn, storiesMissingDraft } from "../domain/draft-coverage.ts";
import { storyNumberOfDir } from "../domain/whats-new.ts";
import { WHATS_NEW_DRAFT_FILE } from "./whats-new-files.ts";

/**
 * Bộ đọc Kiểm đủ nháp (G4; 128, ADR-0059 mục 18). Chỉ tooling/test dùng (test toàn repo trong `pnpm verify`); server không gọi.
 * Không ném, không ghi log. Độc lập với kiểm 122 (`whatsNewRepoProblems`) và lệnh gom (124): không đổi hợp đồng của chúng.
 */

/** Roadmap chung, tương đối gốc repo: bắt buộc có. */
const MAIN_ROADMAP = "docs/product/roadmap.md";
/** Thư mục tool: mỗi `<tool>/roadmap.md` (nếu có) là một nguồn ✅. */
const TOOLS_DIR = "docs/product/tools";
const ROADMAP_FILE = "roadmap.md";
const UNREADABLE_FILE = "không đọc được file";
const UNREADABLE_DIR = "không đọc được thư mục";
const HINT = '(nháp có ghi chú hoặc "noNote" kèm lý do)';

const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const relTo = (repoDir: string, abs: string): string => path.relative(repoDir, abs).split(path.sep).join("/");

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** Tên mục con của thư mục, sắp theo tên; không đọc được → `null`. */
function listNames(dir: string): string[] | null {
  try {
    return readdirSync(dir).sort(byString);
  } catch {
    return null;
  }
}

/**
 * Các file nguồn ✅ (128, D-2), đường dẫn tuyệt đối: `docs/product/roadmap.md` (luôn có trong danh sách, vắng thì bộ đọc báo lỗi)
 * rồi `docs/product/tools/<tool>/roadmap.md` có thật, sắp theo tên tool. Không đọc `docs/product/epics/*`.
 */
export function whatsNewRoadmapFiles(repoDir: string): string[] {
  const toolsDir = path.join(repoDir, TOOLS_DIR);
  const tools = (listNames(toolsDir) ?? []).map((t) => path.join(toolsDir, t, ROADMAP_FILE)).filter((f) => existsSync(f));
  return [path.join(repoDir, MAIN_ROADMAP), ...tools];
}

export interface WhatsNewDoneStory {
  readonly story: string;
  /** File roadmap đầu tiên có dòng ✅ của story, tương đối gốc repo, phân cách `/`. */
  readonly file: string;
}

export interface WhatsNewDoneStoriesResult {
  readonly stories: readonly WhatsNewDoneStory[];
  /** Dòng `<file roadmap tương đối gốc repo>: không đọc được file`. */
  readonly problems: readonly string[];
}

export interface WhatsNewRoadmapSource {
  readonly repoDir: string;
  /** Mặc định `whatsNewRoadmapFiles(repoDir)`. */
  readonly roadmapFiles?: readonly string[];
}

/** Story ✅ của các file roadmap (theo thứ tự file rồi thứ tự dòng, bỏ trùng; mỗi story gắn file đầu tiên có dòng ✅ của nó). */
export function readDoneStories({ repoDir, roadmapFiles = whatsNewRoadmapFiles(repoDir) }: WhatsNewRoadmapSource): WhatsNewDoneStoriesResult {
  const stories: WhatsNewDoneStory[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const abs of roadmapFiles) {
    const file = relTo(repoDir, abs);
    let text: string;
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      problems.push(`${file}: ${UNREADABLE_FILE}`);
      continue;
    }
    for (const story of doneStoriesIn(text)) {
      if (seen.has(story)) continue;
      seen.add(story);
      stories.push({ story, file });
    }
  }
  return { stories, problems };
}

export interface WhatsNewCoverageDirs extends WhatsNewRoadmapSource {
  /** `docs/features`. */
  readonly featuresDir: string;
}

/**
 * Kiểm đủ nháp (G4; 128, D-3, D-4): mọi story ✅ ngoài `WHATS_NEW_EXEMPT_STORIES` phải có file `whats-new.json` trong ít nhất một
 * thư mục `docs/features/<số>-*` cùng số (chỉ xét có file, không parse: file sai định dạng do kiểm 122 báo). Trả mọi dòng lỗi
 * (rỗng = sạch): trước là file không đọc được, sau là mỗi story thiếu đúng một dòng, sắp theo số story tăng dần.
 */
export function whatsNewCoverageProblems(dirs: WhatsNewCoverageDirs): string[] {
  const { repoDir, featuresDir } = dirs;
  const done = readDoneStories(dirs);
  const featuresRel = relTo(repoDir, featuresDir);
  const names = listNames(featuresDir);
  if (names === null) return [...done.problems, `${featuresRel}: ${UNREADABLE_DIR}`];

  const dirsOf = new Map<string, string[]>();
  const withDraft = new Set<string>();
  for (const name of names) {
    const story = storyNumberOfDir(name);
    if (story === null || !isDir(path.join(featuresDir, name))) continue;
    dirsOf.set(story, [...(dirsOf.get(story) ?? []), name]);
    if (isFile(path.join(featuresDir, name, WHATS_NEW_DRAFT_FILE))) withDraft.add(story);
  }

  const fileOf = new Map(done.stories.map((s) => [s.story, s.file]));
  const missing = storiesMissingDraft(
    done.stories.map((s) => s.story),
    withDraft,
    WHATS_NEW_EXEMPT_STORIES,
  ).map((story) => {
    const prefix = `${fileOf.get(story) ?? ""}: story ${story} đã ✅ nhưng`;
    const specDirs = dirsOf.get(story) ?? [];
    if (specDirs.length === 0) {
      return `${prefix} không có thư mục ${featuresRel}/${story}-*; tạo ${featuresRel}/${story}-<slug>/${WHATS_NEW_DRAFT_FILE} ${HINT}`;
    }
    const expected = specDirs.map((d) => `${featuresRel}/${d}/${WHATS_NEW_DRAFT_FILE}`).join(", ");
    return `${prefix} thiếu Mục nháp Có gì mới: chưa có ${expected} ${HINT}`;
  });
  return [...done.problems, ...missing];
}
