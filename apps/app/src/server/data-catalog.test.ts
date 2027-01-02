import { expect, it } from "vitest";
import { openAppStorage } from "../shared/infrastructure/sqlite/app-storage.ts";
import { catalogEntryOf, DATA_CATALOG, dataKindOf } from "./data-catalog.ts";

const tables = (): string[] => {
  const db = openAppStorage({ path: ":memory:" });
  const rows = db.raw.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name").all() as { name: string }[];
  db.close();
  return [...rows.map((r) => r.name), "sqlite_schema"];
};

// Đỏ ở đây = vừa thêm hoặc bỏ bảng: khai loại của nó ở `DATA_CATALOG` (spec 228, mục Luật).
it("228 AC-1 mọi bảng đều được khai đúng một loại, không dòng nào thừa", () => {
  const all = tables();
  expect(all.filter((t) => catalogEntryOf(t) === undefined)).toEqual([]);
  const matches = (name: string, table: string) => (name.endsWith("_") ? table.startsWith(name) : table === name);
  expect(all.filter((t) => DATA_CATALOG.filter(([name]) => matches(name, t)).length !== 1)).toEqual([]);
  expect(DATA_CATALOG.filter(([name]) => !all.some((t) => matches(name, t))).map(([name]) => name)).toEqual([]);
});

it("228 AC-1 ba loại sẽ được dọn chỉ gồm đúng bảng của nó; dữ liệu cá nhân gồm Todo, log work, bộ rule, memo", () => {
  const of = (kind: string) => tables().filter((t) => dataKindOf(t) === kind);
  expect([of("issue_content"), of("issue_translation"), of("translation_cache")]).toEqual([["content"], ["content_translation"], ["translation"]]);
  expect([...new Set(of("personal").map((t) => t.split("_")[0]))]).toEqual(["catchup", "logging", "todo", "worklog"]);
  expect(dataKindOf("bang_la")).toBe("other");
});
