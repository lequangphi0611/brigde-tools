import { describe, expect, it } from "vitest";
import { inspectZipEntries } from "./inspect-zip-entries.ts";

const MIG = "apps/app/src/shared/infrastructure/sqlite/migrations";
function zip(top: string, extra: string[] = [], omit: string[] = []): string[] {
  const base = [
    "package.json",
    "pnpm-lock.yaml",
    "apps/app/src/main.ts",
    "apps/app/src/cli/service/main.ts",
    "scripts/service/launcher.mjs",
    `${MIG}/0001-init.sql`,
    `${MIG}/0002-more.sql`,
  ].filter((f) => !omit.includes(f));
  return [`${top}/`, ...base.map((f) => `${top}/${f}`), ...extra];
}

describe("inspectZipEntries", () => {
  it("hợp lệ: thư mục gốc, commit, migration lớn nhất", () => {
    expect(inspectZipEntries(zip("brigde-tools-0123abc"))).toEqual({ ok: true, topDir: "brigde-tools-0123abc", commit: "0123abc", maxMigration: 2 });
    expect(inspectZipEntries(zip("brigde-tools-main"))).toMatchObject({ ok: true, commit: null });
  });
  it("chấp nhận phân tách \\", () => {
    expect(inspectZipEntries(zip("brigde-tools-main").map((e) => e.replaceAll("/", "\\")))).toMatchObject({ ok: true, maxMigration: 2 });
  });
  it("hai thư mục gốc", () => {
    expect(inspectZipEntries([...zip("a"), "b/x.txt"])).toEqual({ ok: false, error: "zip_layout" });
  });
  it.each(["package.json", "pnpm-lock.yaml", "apps/app/src/main.ts", "apps/app/src/cli/service/main.ts", "scripts/service/launcher.mjs"])("thiếu %s", (f) => {
    expect(inspectZipEntries(zip("t", [], [f]))).toEqual({ ok: false, error: "zip_layout" });
  });
  it("mục có .. hoặc tuyệt đối", () => {
    expect(inspectZipEntries(zip("t", ["t/../evil"]))).toEqual({ ok: false, error: "zip_layout" });
    expect(inspectZipEntries([...zip("t"), "/etc/passwd"])).toEqual({ ok: false, error: "zip_layout" });
    expect(inspectZipEntries([...zip("t"), "C:/x"])).toEqual({ ok: false, error: "zip_layout" });
  });
  it("không có migration hoặc migration sai mẫu", () => {
    expect(inspectZipEntries(zip("t", [], [`${MIG}/0001-init.sql`, `${MIG}/0002-more.sql`]))).toEqual({ ok: false, error: "zip_layout" });
    expect(inspectZipEntries(zip("t", [`t/${MIG}/bad name.sql`]))).toEqual({ ok: false, error: "zip_layout" });
  });
  it("rỗng", () => {
    expect(inspectZipEntries([])).toEqual({ ok: false, error: "zip_layout" });
  });
});
