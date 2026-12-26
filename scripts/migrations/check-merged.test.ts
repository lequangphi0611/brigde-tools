import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
// @ts-expect-error — module .mjs không có khai báo kiểu
import { changedMergedMigrations } from "./check-merged.mjs";

let repo = "";
let dir = "";
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "migrations-"));
  dir = join(repo, "apps/app/src/shared/infrastructure/sqlite/migrations");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "0001-a.sql"), "create table a (id integer);\n");
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "ignore" });
  git("init", "-q");
  git("add", ".");
  git("commit", "-qm", "goc");
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

const statuses = () => (changedMergedMigrations(repo, "HEAD") as string[]).map((l) => l[0]);

it("thêm migration mới thì qua", () => {
  writeFileSync(join(dir, "0002-b.sql"), "create table b (id integer);\n");
  expect(statuses()).toEqual([]);
});

it("sửa, xoá, đổi tên migration đã merge thì báo", () => {
  writeFileSync(join(dir, "0001-a.sql"), "create table a (id text);\n");
  expect(statuses()).toEqual(["M"]);
  renameSync(join(dir, "0001-a.sql"), join(dir, "0003-a.sql"));
  expect(statuses()).toEqual(["D"]);
});
