import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WHATS_NEW_BATCH_DIR, readWhatsNewBatchDir, readWhatsNewDrafts, readWhatsNewGatherInput, whatsNewRepoProblems } from "./whats-new-files.ts";

const TOOLS = ["app", "translator", "worklog-assistant"];
const TEXT = "Giờ bạn ghim được issue lên đầu Inbox bằng nút ghim ở mỗi dòng.";
const entry = { tool: "translator", audience: "everyone", kind: "feature", text: TEXT };
const batchJson = (id: string) => JSON.stringify({ id, date: id.slice(0, 10), publish: true, stories: ["130"], entries: [entry] });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "whats-new-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("readWhatsNewBatchDir (122, AC-9)", () => {
  it("bỏ đợt lỗi, giữ đợt hợp lệ, bỏ qua file không phải .json; không ném, không log", () => {
    writeFileSync(path.join(dir, "a.json"), batchJson("2026-12-30-a"));
    writeFileSync(path.join(dir, "2026-12-30-b.json"), batchJson("2026-12-30-b"));
    writeFileSync(path.join(dir, "2026-12-31-c.json"), "{ hỏng");
    writeFileSync(path.join(dir, "ghi-chu.txt"), "không phải đợt");
    const log = vi.spyOn(console, "log");
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");

    const r = readWhatsNewBatchDir(dir, TOOLS);

    expect(r.batches.map((b) => b.id)).toEqual(["2026-12-30-b"]);
    expect(r.problems.map((p) => p.file)).toEqual(["2026-12-31-c.json", "a.json"].sort());
    const byFile = new Map(r.problems.map((p) => [p.file, p.problems]));
    expect(byFile.get("a.json")?.join(" ")).toContain("id");
    expect(byFile.get("a.json")?.join(" ")).toContain("tên file");
    expect(byFile.get("2026-12-31-c.json")).toEqual(["invalid_json"]);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("thư mục không tồn tại → rỗng", () => {
    expect(readWhatsNewBatchDir(path.join(dir, "khong-co"), TOOLS)).toEqual({ batches: [], problems: [] });
  });

  it("thư mục con tên .json bị bỏ qua; thứ tự đợt theo tên file", () => {
    mkdirSync(path.join(dir, "2026-12-29-x.json"));
    writeFileSync(path.join(dir, "2026-12-31-z.json"), batchJson("2026-12-31-z"));
    writeFileSync(path.join(dir, "2026-12-30-y.json"), batchJson("2026-12-30-y"));
    const r = readWhatsNewBatchDir(dir, TOOLS);
    expect(r.batches.map((b) => b.id)).toEqual(["2026-12-30-y", "2026-12-31-z"]);
    expect(r.problems).toEqual([]);
  });

  it("đường dẫn là file chứ không phải thư mục → vấn đề, không ném", () => {
    const file = path.join(dir, "khong-phai-thu-muc");
    writeFileSync(file, "x");
    const r = readWhatsNewBatchDir(file, TOOLS);
    expect(r.batches).toEqual([]);
    expect(r.problems).toHaveLength(1);
  });

  it("WHATS_NEW_BATCH_DIR trỏ tới apps/app/whats-new của cây mã nguồn (không phụ thuộc cwd)", () => {
    const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
    expect(path.basename(appDir)).toBe("app");
    expect(path.basename(path.dirname(appDir))).toBe("apps");
    expect(WHATS_NEW_BATCH_DIR).toBe(path.join(appDir, "whats-new"));
  });
});

describe("readWhatsNewDrafts (122, D-5)", () => {
  const story = (name: string, content?: string): void => {
    mkdirSync(path.join(dir, name));
    writeFileSync(path.join(dir, name, "spec.md"), "# spec");
    if (content !== undefined) writeFileSync(path.join(dir, name, "whats-new.json"), content);
  };

  it("quét thư mục story có whats-new.json; số story lấy từ tên thư mục; bỏ thư mục không khớp và file lẻ", () => {
    story("130-ghim-issue", JSON.stringify({ entries: [entry] }));
    story("120a-sua-loi", JSON.stringify({ noNote: "Chỉ đổi phần nền, người dùng không thấy gì." }));
    story("131-chua-co-nhap");
    story("drafts", JSON.stringify({ entries: [entry] }));
    writeFileSync(path.join(dir, "README.md"), "# features");

    const r = readWhatsNewDrafts(dir, TOOLS);

    expect(r.problems).toEqual([]);
    expect(r.drafts).toEqual([
      { story: "120a", file: "120a-sua-loi/whats-new.json", draft: { noNote: "Chỉ đổi phần nền, người dùng không thấy gì." } },
      { story: "130", file: "130-ghim-issue/whats-new.json", draft: { entries: [entry] } },
    ]);
  });

  it("nháp lỗi vào problems với đường dẫn tương đối thư mục features, không chặn nháp khác", () => {
    story("130-ghim-issue", JSON.stringify({ entries: [{ ...entry, tool: "admin" }] }));
    story("131-ok", JSON.stringify({ entries: [entry] }));
    const r = readWhatsNewDrafts(dir, TOOLS);
    expect(r.drafts.map((d) => d.story)).toEqual(["131"]);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]?.file).toBe("130-ghim-issue/whats-new.json");
    expect(r.problems[0]?.problems[0]).toMatch(/^entries\[0\]\.tool: /);
  });

  it("hai thư mục cùng số đều được trả (kiểm số mơ hồ ở batchReferenceProblems)", () => {
    story("130-a", JSON.stringify({ entries: [entry] }));
    story("130-b", JSON.stringify({ entries: [entry] }));
    expect(readWhatsNewDrafts(dir, TOOLS).drafts.map((d) => d.file)).toEqual(["130-a/whats-new.json", "130-b/whats-new.json"]);
  });

  it("thư mục features không tồn tại → rỗng", () => {
    expect(readWhatsNewDrafts(path.join(dir, "khong-co"), TOOLS)).toEqual({ drafts: [], problems: [] });
  });
});

describe("whatsNewRepoProblems (122, AC-8: dòng lỗi nêu file tương đối gốc repo + đường dẫn trường)", () => {
  const write = (rel: string, content: string): void => {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), content);
  };
  const problemsOf = (): string[] =>
    whatsNewRepoProblems({
      repoDir: dir,
      featuresDir: path.join(dir, "docs/features"),
      batchDir: path.join(dir, "apps/app/whats-new"),
      knownTools: TOOLS,
    });

  it("repo sạch → []; thư mục đợt vắng = chưa có đợt", () => {
    write("docs/features/130-ghim/whats-new.json", JSON.stringify({ entries: [entry] }));
    expect(problemsOf()).toEqual([]);
  });

  it("gom nháp lỗi, đợt lỗi và vấn đề chéo; mỗi dòng `<file tương đối gốc repo>: <đường dẫn trường>: <vấn đề>`", () => {
    write("docs/features/130-ghim/whats-new.json", JSON.stringify({ entries: [entry] }));
    write("docs/features/131-loi/whats-new.json", JSON.stringify({ entries: [{ ...entry, link: "/inbox" }] }));
    write("docs/features/132-a/whats-new.json", JSON.stringify({ entries: [entry] }));
    write("docs/features/132-b/whats-new.json", JSON.stringify({ noNote: "Chỉ đổi phần nền, người dùng không thấy gì." }));
    write("apps/app/whats-new/2026-12-30-hong.json", JSON.stringify({ ...JSON.parse(batchJson("2026-12-30-hong")), publish: "có" }));
    write("apps/app/whats-new/2026-12-31-x.json", JSON.stringify({ ...JSON.parse(batchJson("2026-12-31-x")), stories: ["130", "199"] }));

    expect(problemsOf()).toEqual([
      'docs/features/131-loi/whats-new.json: entries[0]: trường thừa "link"',
      "apps/app/whats-new/2026-12-30-hong.json: publish: phải là true hoặc false",
      'docs/features/132-a/whats-new.json: (gốc): story "132" có 2 nháp (số story mơ hồ)',
      'docs/features/132-b/whats-new.json: (gốc): story "132" có 2 nháp (số story mơ hồ)',
      'apps/app/whats-new/2026-12-31-x.json: stories: đợt 2026-12-31-x: story "199" không có nháp',
    ]);
  });
});

describe("readWhatsNewGatherInput (124, D-2, AC-1, AC-3, AC-4, AC-5)", () => {
  const write = (rel: string, content: unknown): void => {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), typeof content === "string" ? content : JSON.stringify(content));
  };
  const dirs = () => ({
    repoDir: dir,
    featuresDir: path.join(dir, "docs/features"),
    batchDir: path.join(dir, "apps/app/whats-new"),
    knownTools: TOOLS,
  });
  const NO_NOTE = { noNote: "Chỉ đổi phần nền, người dùng không thấy gì." };
  const f201 = { tool: "translator", audience: "everyone", kind: "feature", text: "Giờ bạn ghim được issue lên đầu Inbox." };
  const f202 = { tool: "app", audience: "admin", kind: "feature", text: "Giờ admin xem được danh sách thành viên mới." };
  const x202 = { tool: "translator", audience: "everyone", kind: "fix", text: "Sửa lỗi bản dịch không hiện ở Inbox." };
  const f204 = { tool: "worklog-assistant", audience: "everyone", kind: "feature", text: "Giờ bạn xem được lịch log work theo tuần." };

  it("AC-1: liệt kê đúng story chưa phát hành (bỏ noNote và story đã thuộc đợt bỏ qua), mục tính năng kèm story, id đợt có sẵn", () => {
    write("docs/features/201-ghim/whats-new.json", { entries: [f201] });
    write("docs/features/202-admin/whats-new.json", { entries: [f202, x202] });
    write("docs/features/203-nen/whats-new.json", NO_NOTE);
    write("docs/features/204-lich/whats-new.json", { entries: [f204] });
    write("apps/app/whats-new/2026-12-20-a.json", { id: "2026-12-20-a", date: "2026-12-20", publish: false, stories: ["204"], entries: [] });

    const r = readWhatsNewGatherInput(dirs(), "2026-12-22T03:00:00Z");

    expect(r).toEqual({
      date: "2026-12-22",
      stories: ["201", "202"],
      features: [
        { story: "201", ...f201 },
        { story: "202", ...f202 },
      ],
      fixLine: { tool: "translator", audience: "everyone", kind: "fix", text: "Sửa một số lỗi." },
      existingBatchIds: ["2026-12-20-a"],
      problems: [],
    });
  });

  it("AC-3: date = ngày giờ VN của nowIso (biên 17:00Z)", () => {
    expect(readWhatsNewGatherInput(dirs(), "2026-12-29T18:00:00Z").date).toBe("2026-12-30");
    expect(readWhatsNewGatherInput(dirs(), "2026-12-29T16:59:59Z").date).toBe("2026-12-29");
  });

  it("AC-4: repo không sạch → problems đúng bằng các dòng của whatsNewRepoProblems; không ném, không log", () => {
    write("docs/features/201-ghim/whats-new.json", { entries: [f201] });
    write("docs/features/205-loi/whats-new.json", { entries: [{ ...f201, link: "/inbox" }] });
    write("apps/app/whats-new/2026-12-20-a.json", { id: "2026-12-20-a", date: "2026-12-20", publish: true, stories: ["201", "299"], entries: [f201] });
    const log = vi.spyOn(console, "log");
    const error = vi.spyOn(console, "error");

    const r = readWhatsNewGatherInput(dirs(), "2026-12-22T03:00:00Z");

    expect(r.problems).toEqual(whatsNewRepoProblems(dirs()));
    expect(r.problems.length).toBeGreaterThan(0);
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("AC-5: mọi nháp noNote hoặc đã thuộc đợt → stories [], features [], fixLine null; thư mục vắng cũng vậy", () => {
    expect(readWhatsNewGatherInput(dirs(), "2026-12-22T03:00:00Z")).toEqual({
      date: "2026-12-22",
      stories: [],
      features: [],
      fixLine: null,
      existingBatchIds: [],
      problems: [],
    });
    write("docs/features/203-nen/whats-new.json", NO_NOTE);
    write("docs/features/204-lich/whats-new.json", { entries: [f204] });
    write("apps/app/whats-new/2026-12-20-a.json", { id: "2026-12-20-a", date: "2026-12-20", publish: true, stories: ["204"], entries: [f204] });
    const r = readWhatsNewGatherInput(dirs(), "2026-12-22T03:00:00Z");
    expect(r).toMatchObject({ stories: [], features: [], fixLine: null, existingBatchIds: ["2026-12-20-a"], problems: [] });
  });
});
