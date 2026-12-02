import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFileLineLog } from "./file-line-log.ts";

const clock = { now: () => new Date("2026-12-01T03:00:00.000Z") };
let root: string;
afterEach(() => {
  try { chmodSync(root, 0o700); } catch { /* */ }
  rmSync(root, { recursive: true, force: true });
});
function setup() {
  root = mkdtempSync(path.join(tmpdir(), "log-"));
  return path.join(root, "logs");
}

describe("createFileLineLog", () => {
  it("AC-25: tạo thư mục, ghi dòng với tiền tố giờ UTC, nối tiếp", () => {
    const dir = setup();
    const log = createFileLineLog({ dir, clock });
    log.write("[poll] OK a");
    log.write("[queue] b");
    expect(readFileSync(path.join(dir, "app.log"), "utf8")).toBe(
      "2026-12-01T03:00:00.000Z [poll] OK a\n2026-12-01T03:00:00.000Z [queue] b\n",
    );
  });

  it("AC-26: xoay vòng, tối đa 5 file", () => {
    const dir = setup();
    const log = createFileLineLog({ dir, clock, maxBytes: 100, maxFiles: 5 });
    for (let i = 0; i < 40; i++) log.write(`line-${i}-${"x".repeat(60)}`);
    expect(readdirSync(dir).sort()).toEqual(["app.1.log", "app.2.log", "app.3.log", "app.4.log", "app.log"]);
    const newest = readFileSync(path.join(dir, "app.log"), "utf8");
    const prev = readFileSync(path.join(dir, "app.1.log"), "utf8");
    expect(newest).toContain("line-39");
    expect(prev).not.toContain("line-39");
    expect(prev.length).toBeGreaterThanOrEqual(100);
  });

  it("AC-26: app.log -> app.1.log giữ nội dung cũ, dòng mới vào file mới", () => {
    const dir = setup();
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "app.log"), "old\n");
    const log = createFileLineLog({ dir, clock, maxBytes: 4 });
    log.write("new");
    expect(readFileSync(path.join(dir, "app.1.log"), "utf8")).toBe("old\n");
    expect(readFileSync(path.join(dir, "app.log"), "utf8")).toContain("new");
  });

  it("AC-27: lỗi ghi in đúng một dòng FAIL, không ném, không lặp; ghi lại được thì reset", () => {
    root = mkdtempSync(path.join(tmpdir(), "log-"));
    // `logs` là một file nên mkdir/append lỗi
    const dir = path.join(root, "logs");
    writeFileSync(dir, "not a dir");
    const fails: string[] = [];
    const log = createFileLineLog({ dir, clock, onFailure: (l) => fails.push(l) });
    log.write("a");
    log.write("b");
    expect(fails).toHaveLength(1);
    expect(fails[0]).toMatch(/^\[log\] FAIL code=[A-Z]+$/);
    rmSync(dir);
    log.write("c");
    expect(readFileSync(path.join(dir, "app.log"), "utf8")).toContain("c");
    writeFileSync(path.join(root, "x"), "");
    rmSync(dir, { recursive: true });
    writeFileSync(dir, "again");
    log.write("d");
    expect(fails).toHaveLength(2);
  });

  it("AC-27: xoay vòng lỗi thì vẫn ghi vào app.log hiện tại", () => {
    const dir = setup();
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "app.log"), "old-old\n");
    // app.3.log đổi tên đè lên app.4.log (thư mục không rỗng) -> ENOTEMPTY
    for (const n of [3, 4]) {
      mkdirSync(path.join(dir, `app.${n}.log`));
      writeFileSync(path.join(dir, `app.${n}.log`, "f"), "");
    }
    const fails: string[] = [];
    const log = createFileLineLog({ dir, clock, maxBytes: 4, onFailure: (l) => fails.push(l) });
    log.write("z");
    log.write("y");
    log.write("x");
    expect(fails).toHaveLength(1);
    expect(readFileSync(path.join(dir, "app.log"), "utf8")).toContain("z");
  });
});
