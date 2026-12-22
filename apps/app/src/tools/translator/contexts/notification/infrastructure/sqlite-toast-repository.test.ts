import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../../../shared/infrastructure/sqlite/app-storage.ts";
import { loadMigrations } from "../../../../../shared/infrastructure/sqlite/migrations.ts";
import type { Database } from "../../../../../shared/infrastructure/sqlite/open-database.ts";
import { clearAllTables } from "../../../../../shared/testing/clear-storage.ts";
import { SqliteToastRepository } from "./sqlite-toast-repository.ts";

const T = (s: string) => `2026-11-20T10:00:${s}.000Z`;
let db: Database;
let repo: SqliteToastRepository;
beforeEach(() => {
  db = openAppStorage({ path: ":memory:" });
  repo = new SqliteToastRepository(db);
});
const rows = () => db.raw.prepare("SELECT issue_id, kind, status, last_error FROM toast ORDER BY id").all();
const rec = (issueId: string, at = T("00")) => repo.recordIfAbsent({ projectId: "p", issueId, kind: "new_issue", at });

describe("migration 0006 + SqliteToastRepository (AC-8)", () => {
  it("có bảng toast, UNIQUE (issue_id, kind), kind/status bị ràng buộc", () => {
    expect(loadMigrations().some((m) => m.name === "0006-notification")).toBe(true);
    expect(db.schemaVersion()).toBe(loadMigrations().length);
    expect(rec("X")).toBe(true);
    expect(() => db.raw.prepare("INSERT INTO toast (project_id, issue_id, kind, status, created_at, updated_at) VALUES ('p','X','new_issue','pending','t','t')").run()).toThrow();
    expect(() => db.raw.prepare("INSERT INTO toast (project_id, issue_id, kind, status, created_at, updated_at) VALUES ('p','Z','khac','pending','t','t')").run()).toThrow();
  });

  it("recordIfAbsent: chỉ một hàng pending mỗi (issue, kind), lần hai trả false và không ghi đè", () => {
    expect(rec("X", T("00"))).toBe(true);
    expect(rec("X", T("30"))).toBe(false);
    expect(rows()).toEqual([{ issue_id: "X", kind: "new_issue", status: "pending", last_error: null }]);
    expect(repo.get(1)).toMatchObject({ createdAt: T("00"), updatedAt: T("00"), status: "pending" });
  });

  it("claimNextPending: cũ nhất trước, chuyển sang sending, hết thì undefined", () => {
    rec("B", T("05"));
    rec("A", T("01"));
    rec("C", T("05"));
    expect(repo.countPending()).toBe(3);
    expect(repo.claimNextPending(T("10"))).toMatchObject({ issueId: "A", status: "sending", updatedAt: T("10") });
    expect(repo.claimNextPending(T("10"))?.issueId).toBe("B");
    expect(repo.claimNextPending(T("10"))?.issueId).toBe("C");
    expect(repo.claimNextPending(T("10"))).toBeUndefined();
    expect(repo.countPending()).toBe(0);
  });

  it("markSent / markFailed ghi trạng thái và mã", () => {
    rec("A");
    rec("B");
    const a = repo.claimNextPending(T("10"))!;
    const b = repo.claimNextPending(T("10"))!;
    repo.markSent(a.id, T("11"));
    repo.markFailed(b.id, "timeout", T("12"));
    expect(repo.get(a.id)).toMatchObject({ status: "sent", lastError: null, updatedAt: T("11") });
    expect(repo.get(b.id)).toMatchObject({ status: "failed", lastError: "timeout", updatedAt: T("12") });
  });

  it("failInterrupted: chỉ hàng sending -> failed interrupted, trả số hàng", () => {
    for (const id of ["A", "B", "C", "D"]) rec(id);
    const a = repo.claimNextPending(T("10"))!;
    const b = repo.claimNextPending(T("10"))!;
    const c = repo.claimNextPending(T("10"))!;
    repo.markSent(a.id, T("11"));
    repo.markFailed(c.id, "timeout", T("11"));
    expect(repo.failInterrupted(T("20"))).toBe(1);
    expect(repo.get(b.id)).toMatchObject({ status: "failed", lastError: "interrupted", updatedAt: T("20") });
    expect(repo.get(a.id)?.status).toBe("sent");
    expect(repo.get(c.id)?.lastError).toBe("timeout");
    expect(repo.countPending()).toBe(1);
    expect(repo.failInterrupted(T("21"))).toBe(0);
  });

  it("clearAllTables xoá cả bảng toast và id bắt đầu lại", () => {
    rec("A");
    clearAllTables(db);
    expect(rows()).toEqual([]);
    rec("A");
    expect(repo.get(1)?.issueId).toBe("A");
  });
});

describe("120a SqliteToastRepository.deleteForIssues", () => {
  it("xoá mọi hàng của các issue đã cho (mọi trạng thái), giữ issue khác; trả số hàng; rỗng → 0", () => {
    rec("A");
    rec("B");
    rec("C");
    repo.claimNextPending(T("01"));
    expect(repo.deleteForIssues(["A", "C", "KHONG_CO"])).toBe(2);
    expect(rows()).toEqual([{ issue_id: "B", kind: "new_issue", status: "pending", last_error: null }]);
    expect(repo.deleteForIssues([])).toBe(0);
  });

  it("chia lô: 1200 issue", () => {
    const ids = Array.from({ length: 1200 }, (_, i) => `I${i}`);
    for (const id of ids) rec(id);
    expect(repo.deleteForIssues(ids)).toBe(1200);
    expect(repo.countPending()).toBe(0);
  });
});
