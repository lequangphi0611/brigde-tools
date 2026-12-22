import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { hasNote } from "../../apps/app/src/contexts/whats-new/domain/whats-new.ts";
import { readDoneStories, whatsNewCoverageProblems } from "../../apps/app/src/contexts/whats-new/infrastructure/whats-new-coverage.ts";
import { WHATS_NEW_BATCH_DIR, readWhatsNewDrafts, whatsNewRepoProblems } from "../../apps/app/src/contexts/whats-new/infrastructure/whats-new-files.ts";
import { WHATS_NEW_TOOLS } from "../../apps/app/src/server/tool-catalog.ts";

/**
 * Kiểm toàn repo "Có gì mới" trong `pnpm verify` (122, AC-8, AC-11; ADR-0059). Vỏ mỏng: chỉ gọi hàm export của context
 * `contexts/whats-new`, không tự viết luật. Dòng lỗi (`<file tương đối gốc repo>: <đường dẫn trường>: <vấn đề>`) dựng ở
 * `whatsNewRepoProblems`, định dạng khoá bằng unit test của context.
 */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FEATURES = path.join(REPO, "docs/features");
const relRepo = (abs: string): string => path.relative(REPO, abs).split(path.sep).join("/");

const drafts = readWhatsNewDrafts(FEATURES, WHATS_NEW_TOOLS);

describe("Có gì mới: nội dung repo (122, AC-8)", () => {
  it("thư mục đợt là apps/app/whats-new (vắng = chưa có đợt nào)", () => {
    expect(relRepo(WHATS_NEW_BATCH_DIR)).toBe("apps/app/whats-new");
  });

  it("mọi nháp, mọi đợt hợp lệ và không có vấn đề chéo", () => {
    const lines = whatsNewRepoProblems({ repoDir: REPO, featuresDir: FEATURES, batchDir: WHATS_NEW_BATCH_DIR, knownTools: WHATS_NEW_TOOLS });
    expect(lines).toEqual([]);
  });

  it("không pass rỗng: quét được ít nhất một nháp", () => {
    expect(existsSync(FEATURES)).toBe(true);
    expect(drafts.drafts.length).toBeGreaterThan(0);
  });
});

describe("Có gì mới: story 122 dùng chính định dạng của mình (AC-11)", () => {
  it("docs/features/122-whats-new-format/whats-new.json là nháp không có note kèm lý do", () => {
    const own = drafts.drafts.find((d) => d.file === "122-whats-new-format/whats-new.json");
    expect(own?.story).toBe("122");
    expect(own !== undefined && !hasNote(own.draft) && own.draft.noNote.length > 0).toBe(true);
  });
});

describe("Có gì mới: Kiểm đủ nháp G4 (128, AC-9)", () => {
  it("mọi story ✅ (roadmap chung + roadmap tool) ngoài tập miễn có whats-new.json trong thư mục spec cùng số", () => {
    expect(whatsNewCoverageProblems({ repoDir: REPO, featuresDir: FEATURES })).toEqual([]);
  });

  it("không pass rỗng: đọc được story ✅, có ít nhất 122 và 143", () => {
    const done = readDoneStories({ repoDir: REPO });
    expect(done.problems).toEqual([]);
    expect(done.stories.map((s) => s.story)).toEqual(expect.arrayContaining(["122", "143"]));
  });
});
