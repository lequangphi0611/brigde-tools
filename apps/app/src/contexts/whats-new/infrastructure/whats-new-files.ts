import { type Dirent, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type WhatsNewGatherFeature, batchReferenceProblems, whatsNewGatherPlan } from "../domain/release-rules.ts";
import { whatsNewDateOf } from "../domain/visibility.ts";
import { storyNumberOfDir, type WhatsNewBatch, type WhatsNewDraft, type WhatsNewEntry } from "../domain/whats-new.ts";
import { parseWhatsNewBatch, parseWhatsNewDraft } from "./whats-new-schema.ts";

/**
 * Bộ đọc file Có gì mới (122, D-5; ADR-0059). Không ném, không ghi log: trả phần hợp lệ và danh sách vấn đề theo file.
 * 125 nối hành vi "bỏ đợt lỗi + log, app chạy tiếp" lên `readWhatsNewBatchDir`.
 */

/** Thư mục đợt phát hành `apps/app/whats-new` của cây mã nguồn, tính theo vị trí file này (như `BUILD_INFO_FILE`), không theo `cwd`. */
export const WHATS_NEW_BATCH_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../whats-new");

/** Tên file đặt nháp trong thư mục story (`docs/features/<NNN-slug>/`). */
export const WHATS_NEW_DRAFT_FILE = "whats-new.json";

/** Vấn đề của một file; `file` tương đối thư mục được đọc, phân cách `/`. */
export interface WhatsNewFileProblems {
  readonly file: string;
  readonly problems: readonly string[];
}

export interface WhatsNewBatchDirResult {
  readonly batches: readonly WhatsNewBatch[];
  readonly problems: readonly WhatsNewFileProblems[];
}

export interface WhatsNewFileDraft {
  readonly story: string;
  readonly file: string;
  readonly draft: WhatsNewDraft;
}

export interface WhatsNewDraftsResult {
  readonly drafts: readonly WhatsNewFileDraft[];
  readonly problems: readonly WhatsNewFileProblems[];
}

const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException | null)?.code === "ENOENT";

/** Mục con của thư mục, sắp theo tên; vắng → `[]`; lỗi khác → `null`. */
function listDir(dir: string): Dirent[] | null {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  } catch (e) {
    return isMissing(e) ? [] : null;
  }
}

function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

const UNREADABLE_DIR = "không đọc được thư mục";
const UNREADABLE_FILE = "không đọc được file";

/**
 * Đọc mọi `*.json` (file thường) trong thư mục đợt: mỗi file một đợt, `id` phải bằng tên file (bỏ `.json`). File khác bỏ qua;
 * thư mục vắng = chưa có đợt nào; một file lỗi không chặn file khác. Đợt sắp theo tên file.
 */
export function readWhatsNewBatchDir(dir: string, knownTools: readonly string[]): WhatsNewBatchDirResult {
  const entries = listDir(dir);
  if (entries === null) return { batches: [], problems: [{ file: ".", problems: [UNREADABLE_DIR] }] };
  const batches: WhatsNewBatch[] = [];
  const problems: WhatsNewFileProblems[] = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith(".json")) continue;
    const text = readText(path.join(dir, e.name));
    if (text === null) {
      problems.push({ file: e.name, problems: [UNREADABLE_FILE] });
      continue;
    }
    const r = parseWhatsNewBatch(text, knownTools);
    if (!r.ok) {
      problems.push({ file: e.name, problems: r.problems });
      continue;
    }
    const expected = e.name.slice(0, -".json".length);
    if (r.value.id !== expected) {
      problems.push({ file: e.name, problems: [`id: "${r.value.id}" khác tên file "${expected}"`] });
      continue;
    }
    batches.push(r.value);
  }
  return { batches, problems };
}

/**
 * Quét `<featuresDir>/<NNN-slug>/whats-new.json` (thư mục không khớp `^\d{3}[a-z]?-` bỏ qua; thư mục story chưa có nháp bỏ qua).
 * Chỉ tooling/test dùng; server không đọc nháp. Hai thư mục cùng số đều được trả (số mơ hồ kiểm ở `batchReferenceProblems`).
 */
export function readWhatsNewDrafts(featuresDir: string, knownTools: readonly string[]): WhatsNewDraftsResult {
  const entries = listDir(featuresDir);
  if (entries === null) return { drafts: [], problems: [{ file: ".", problems: [UNREADABLE_DIR] }] };
  const drafts: WhatsNewFileDraft[] = [];
  const problems: WhatsNewFileProblems[] = [];
  for (const e of entries) {
    const story = e.isDirectory() ? storyNumberOfDir(e.name) : null;
    if (story === null) continue;
    const file = `${e.name}/${WHATS_NEW_DRAFT_FILE}`;
    let text: string;
    try {
      text = readFileSync(path.join(featuresDir, e.name, WHATS_NEW_DRAFT_FILE), "utf8");
    } catch (err) {
      if (!isMissing(err)) problems.push({ file, problems: [UNREADABLE_FILE] });
      continue;
    }
    const r = parseWhatsNewDraft(text, knownTools);
    if (r.ok) drafts.push({ story, file, draft: r.value });
    else problems.push({ file, problems: r.problems });
  }
  return { drafts, problems };
}

export interface WhatsNewRepoDirs {
  /** Gốc repo: đường dẫn trong dòng lỗi tính tương đối từ đây. */
  readonly repoDir: string;
  /** `docs/features` (nháp). */
  readonly featuresDir: string;
  /** Thư mục đợt (`WHATS_NEW_BATCH_DIR` trong repo thật). */
  readonly batchDir: string;
  readonly knownTools: readonly string[];
}

/**
 * Kiểm toàn repo Có gì mới (122, AC-8): nháp lỗi, đợt lỗi, vấn đề chéo (`batchReferenceProblems`). Trả mọi dòng lỗi (rỗng = sạch),
 * mỗi dòng `<file tương đối gốc repo, phân cách />: <đường dẫn trường>: <vấn đề>`. Vấn đề chéo của đợt gắn vào `stories` của file đợt;
 * vấn đề chỉ ở nháp (hai nháp cùng số) gắn vào `(gốc)` của từng file nháp. Không ném, không log.
 */
export function whatsNewRepoProblems(dirs: WhatsNewRepoDirs): string[] {
  return repoProblemsOf(dirs, readWhatsNewDrafts(dirs.featuresDir, dirs.knownTools), readWhatsNewBatchDir(dirs.batchDir, dirs.knownTools));
}

function repoProblemsOf({ repoDir, featuresDir, batchDir }: WhatsNewRepoDirs, drafts: WhatsNewDraftsResult, batches: WhatsNewBatchDirResult): string[] {
  const rel = (abs: string): string => path.relative(repoDir, abs).split(path.sep).join("/");
  return [
    ...drafts.problems.flatMap((p) => p.problems.map((x) => `${rel(path.join(featuresDir, p.file))}: ${x}`)),
    ...batches.problems.flatMap((p) => p.problems.map((x) => `${rel(path.join(batchDir, p.file))}: ${x}`)),
    ...batchReferenceProblems(drafts.drafts, batches.batches).flatMap((x) =>
      x.batchIds.length > 0
        ? x.batchIds.map((id) => `${rel(path.join(batchDir, `${id}.json`))}: stories: ${x.message}`)
        : drafts.drafts.filter((d) => d.story === x.story).map((d) => `${rel(path.join(featuresDir, d.file))}: (gốc): ${x.message}`),
    ),
  ];
}

/** Đầu vào gom Đợt phát hành (124, D-2), in ra bởi `pnpm -s whats-new-unreleased`. */
export interface WhatsNewGatherInput {
  /** Ngày giờ VN của thời điểm gom (`null` chỉ khi `nowIso` không đọc được). */
  readonly date: string | null;
  readonly stories: readonly string[];
  readonly features: readonly WhatsNewGatherFeature[];
  readonly fixLine: WhatsNewEntry | null;
  /** `id` các đợt đọc được (để `id` đợt mới không trùng). */
  readonly existingBatchIds: readonly string[];
  /** Đúng các dòng của `whatsNewRepoProblems`: khác rỗng thì không gom (sửa repo trước). */
  readonly problems: readonly string[];
}

/**
 * Đọc đầu vào gom (124, D-2): `whatsNewGatherPlan` trên nháp + đợt đọc được, `date` = ngày giờ VN của `nowIso`, id đợt có sẵn, dòng lỗi
 * kiểm toàn repo. Chỉ đọc; không ném, không log.
 */
export function readWhatsNewGatherInput(dirs: WhatsNewRepoDirs, nowIso: string): WhatsNewGatherInput {
  const drafts = readWhatsNewDrafts(dirs.featuresDir, dirs.knownTools);
  const batches = readWhatsNewBatchDir(dirs.batchDir, dirs.knownTools);
  const plan = whatsNewGatherPlan(drafts.drafts, batches.batches);
  return {
    date: whatsNewDateOf(nowIso),
    stories: plan.stories,
    features: plan.features,
    fixLine: plan.fixLine,
    existingBatchIds: batches.batches.map((b) => b.id),
    problems: repoProblemsOf(dirs, drafts, batches),
  };
}
