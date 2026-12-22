import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readDoneStories, whatsNewCoverageProblems, whatsNewRoadmapFiles } from "./whats-new-coverage.ts";
import { whatsNewRepoProblems } from "./whats-new-files.ts";

const TOOLS = ["app", "translator", "worklog-assistant"];
const NOTE = JSON.stringify({ entries: [{ tool: "translator", audience: "everyone", kind: "feature", text: "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim." }] });
const NO_NOTE = JSON.stringify({ noNote: "Chỉ đổi phần nền, người dùng không thấy gì khác." });

let repo: string;
let features: string;
beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), "whats-new-g4-"));
  features = path.join(repo, "docs/features");
  mkdirSync(features, { recursive: true });
});
afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const write = (rel: string, text: string): void => {
  const abs = path.join(repo, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, text);
};
const roadmap = (rel: string, stories: string[]): void => write(rel, ["| # | Story |", "|---|---|", ...stories.map((s) => `| ${s} ✅ | x |`)].join("\n"));
const spec = (dir: string): void => write(`docs/features/${dir}/spec.md`, "# spec");
const draft = (dir: string, text: string): void => write(`docs/features/${dir}/whats-new.json`, text);
const relRepo = (abs: string): string => path.relative(repo, abs).split(path.sep).join("/");
const problems = (): string[] => whatsNewCoverageProblems({ repoDir: repo, featuresDir: features });
const linesFor = (lines: string[], story: string): string[] => lines.filter((l) => l.includes(`story ${story} `));

describe("whatsNewRoadmapFiles, readDoneStories (128, AC-2)", () => {
  it("roadmap chung + roadmap từng tool; không README tool, không epic; một số ở hai file gắn với roadmap chung", () => {
    roadmap("docs/product/roadmap.md", ["200", "201"]);
    roadmap("docs/product/tools/a/roadmap.md", ["201", "202"]);
    roadmap("docs/product/tools/b/README.md", ["203"]);
    roadmap("docs/product/epics/x.md", ["204"]);

    const files = whatsNewRoadmapFiles(repo);
    expect(files.map(relRepo)).toEqual(["docs/product/roadmap.md", "docs/product/tools/a/roadmap.md"]);

    const r = readDoneStories({ repoDir: repo, roadmapFiles: files });
    expect(r.problems).toEqual([]);
    expect(r.stories).toEqual([
      { story: "200", file: "docs/product/roadmap.md" },
      { story: "201", file: "docs/product/roadmap.md" },
      { story: "202", file: "docs/product/tools/a/roadmap.md" },
    ]);
  });

  it("thiếu thư mục docs/product/tools vẫn đọc roadmap chung, không lỗi", () => {
    roadmap("docs/product/roadmap.md", ["200"]);
    const files = whatsNewRoadmapFiles(repo);
    expect(files.map(relRepo)).toEqual(["docs/product/roadmap.md"]);
    expect(readDoneStories({ repoDir: repo, roadmapFiles: files })).toEqual({ stories: [{ story: "200", file: "docs/product/roadmap.md" }], problems: [] });
  });
});

describe("whatsNewCoverageProblems (128)", () => {
  it("AC-3 roadmap chung vắng → đúng một dòng, không pass rỗng", () => {
    expect(problems()).toEqual(["docs/product/roadmap.md: không đọc được file"]);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("roadmap tool có mà không đọc được → dòng lỗi cho file đó", () => {
    roadmap("docs/product/roadmap.md", []);
    roadmap("docs/product/tools/a/roadmap.md", ["200"]);
    chmodSync(path.join(repo, "docs/product/tools/a/roadmap.md"), 0o000);
    expect(problems()).toEqual(["docs/product/tools/a/roadmap.md: không đọc được file"]);
  });

  it("AC-4 story ✅ ngoài tập miễn phải có whats-new.json (entries hay noNote đều đạt); không ném, không log", () => {
    roadmap("docs/product/roadmap.md", ["200", "201", "202", "001"]);
    draft("200-a", NOTE);
    draft("201-b", NO_NOTE);
    spec("202-c");
    spec("001-cu");
    spec("203-d");
    const log = vi.spyOn(console, "log");
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");

    const lines = problems();

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^docs\/product\/roadmap\.md: /);
    expect(lines[0]).toContain("story 202 ");
    expect(lines[0]).toContain("docs/features/202-c/whats-new.json");
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("AC-5 story ✅ không có thư mục spec → một dòng nói không có thư mục", () => {
    roadmap("docs/product/roadmap.md", ["204"]);
    const lines = problems();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^docs\/product\/roadmap\.md: story 204 .*không có thư mục/);
    expect(lines[0]).toContain("docs/features/204-*");
    expect(lines[0]).toContain("docs/features/204-<slug>/whats-new.json");
  });

  it("AC-6 liệt kê mọi story thiếu, một dòng mỗi story, theo số tăng dần, tiền tố là file roadmap có dòng ✅", () => {
    roadmap("docs/product/roadmap.md", ["210"]);
    roadmap("docs/product/tools/a/roadmap.md", ["207b", "205"]);
    spec("205-x");
    spec("207b-y");
    spec("210-z");

    const lines = problems();

    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^docs\/product\/tools\/a\/roadmap\.md: story 205 /);
    expect(lines[1]).toMatch(/^docs\/product\/tools\/a\/roadmap\.md: story 207b /);
    expect(lines[2]).toMatch(/^docs\/product\/roadmap\.md: story 210 /);
    expect(lines[1]).toContain("docs/features/207b-y/whats-new.json");
  });

  it("AC-7 nháp sai định dạng chỉ do kiểm 122 báo; số trùng thư mục: một thư mục có nháp là đạt, không thư mục nào có → một dòng nêu cả hai", () => {
    roadmap("docs/product/roadmap.md", ["220", "221", "222"]);
    draft("220-x", "{ hỏng");
    spec("221-a");
    draft("221-b", NO_NOTE);
    spec("222-a");
    spec("222-b");

    const lines = problems();

    expect(linesFor(lines, "220")).toEqual([]);
    expect(linesFor(lines, "221")).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("story 222 ");
    expect(lines[0]).toContain("docs/features/222-a/whats-new.json, docs/features/222-b/whats-new.json");

    const repo122 = whatsNewRepoProblems({ repoDir: repo, featuresDir: features, batchDir: path.join(repo, "apps/app/whats-new"), knownTools: TOOLS });
    expect(repo122).toEqual(["docs/features/220-x/whats-new.json: invalid_json"]);
  });

  it("roadmapFiles truyền vào được dùng thay cho mặc định", () => {
    roadmap("docs/product/roadmap.md", ["230"]);
    roadmap("khac/roadmap.md", ["231"]);
    const lines = whatsNewCoverageProblems({ repoDir: repo, featuresDir: features, roadmapFiles: [path.join(repo, "khac/roadmap.md")] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^khac\/roadmap\.md: story 231 /);
  });
});
