import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { contentHash, type Content } from "../domain/content.ts";
import { trackedProjectId } from "../domain/issue.ts";
import { SqliteTrackingRepository } from "../infrastructure/sqlite-tracking-repository.ts";
import { formatMentionsIndexedLine, IndexContentMentions } from "./index-content-mentions.ts";

const pid = trackedProjectId({ owner: "fake", ownerType: "org", number: 1 });
const T = "2026-11-20T10:00:00Z";
const content = (id: string, kind: Content["kind"], text: string, author: string | null = null): Content => ({
  id, kind, ghId: kind === "comment" ? id : null, author, text, hash: contentHash(text), ghCreatedAt: kind === "comment" ? T : null, ghUpdatedAt: T, mentions: [],
});

describe("105 AC-9 chỉ mục mention", () => {
  let db: ReturnType<typeof openAppStorage>;
  let repo: SqliteTrackingRepository;
  let uow: SqliteUnitOfWork;
  const mentionsColumn = () => db.raw.prepare("SELECT id, mentions FROM content ORDER BY id").all();
  beforeEach(() => {
    db = openAppStorage({ path: ":memory:" });
    repo = new SqliteTrackingRepository(db);
    uow = new SqliteUnitOfWork(db);
    repo.ensureProject({ id: pid, owner: "fake", ownerType: "org", number: 1 });
    repo.saveIssue({ id: "A", projectId: pid, ghUpdatedAt: T, closed: false, contentsLoaded: true, repo: "acme/web", number: 1, url: "u", assignees: [] });
  });

  it("upsertContents ghi mentions của content (comment có @, body không)", () => {
    repo.upsertContents("A", [
      { ...content("comment:c1", "comment", "cc @Fake-User", "tanaka"), mentions: ["fake-user"] },
      content("body:A", "body", "なし"),
    ]);
    expect(mentionsColumn()).toEqual([
      { id: "body:A", mentions: "[]" },
      { id: "comment:c1", mentions: '["fake-user"]' },
    ]);
    expect(repo.listRelevanceContents(["A"]).get("A")).toEqual([
      { kind: "comment", author: "tanaka", mentions: ["fake-user"], ghCreatedAt: T, ghUpdatedAt: T },
      { kind: "body", author: null, mentions: [], ghCreatedAt: null, ghUpdatedAt: T },
    ]);
  });

  it("chạy bù: content cũ (mentions NULL) được lập chỉ mục, code block → []; lần hai không đổi, không log; log không chứa login", () => {
    const ins = db.raw.prepare("INSERT INTO content (id, issue_id, kind, gh_id, author, text, hash, gh_created_at, gh_updated_at) VALUES (?, 'A', ?, NULL, NULL, ?, 'h', NULL, ?)");
    ins.run("title:A", "title", "@dn-github 題名", T);
    ins.run("body:A", "body", "```\n@dn-github\n```", T);
    ins.run("comment:c1", "comment", "@DN-GitHub 確認", T);
    expect(repo.listRelevanceContents(["A"]).get("A")?.map((c) => c.mentions)).toEqual([[], [], []]);
    const lines: string[] = [];
    const index = new IndexContentMentions({ repository: repo, unitOfWork: uow, log: (l) => lines.push(l), batchSize: 2 });
    expect(index.run()).toBe(3);
    expect(mentionsColumn()).toEqual([
      { id: "body:A", mentions: "[]" },
      { id: "comment:c1", mentions: '["dn-github"]' },
      { id: "title:A", mentions: "[]" },
    ]);
    expect(lines).toEqual(["[tracking] MENTIONS_INDEXED count=3"]);
    expect(lines.join("\n")).not.toMatch(/dn-github/i);
    expect(index.run()).toBe(0);
    expect(lines).toHaveLength(1);
  });

  it("DB rỗng: không làm gì, không log", () => {
    const lines: string[] = [];
    expect(new IndexContentMentions({ repository: repo, unitOfWork: uow, log: (l) => lines.push(l) }).run()).toBe(0);
    expect(lines).toEqual([]);
    expect(formatMentionsIndexedLine(12)).toBe("[tracking] MENTIONS_INDEXED count=12");
  });
});
