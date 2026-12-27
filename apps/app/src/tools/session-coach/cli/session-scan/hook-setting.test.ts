import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HOOK_SETTING_FILE, hookSettingHelp, parseHookSetting, readHookSetting } from "./hook-setting.ts";
import { HomeScanOutput, OUTPUT_DIR } from "./scan-output.ts";

const ONE = { marker: "[đã chạy hộ]", passed: ["đạt"], failed: ["hỏng"] };
const OK = { status: "ok", rules: [ONE] };
let home = "";
const file = (): string => path.join(home, OUTPUT_DIR, HOOK_SETTING_FILE);

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "hook-setting-"));
  await mkdir(path.join(home, OUTPUT_DIR));
});
afterEach(() => rm(home, { recursive: true, force: true }));

describe("file khai câu của hook (201 AC-13)", () => {
  it("một mục, nhiều mục; từ đạt, hỏng là một chữ hoặc một danh sách", () => {
    expect(parseHookSetting(JSON.stringify(ONE))).toEqual(OK);
    expect(parseHookSetting(JSON.stringify([ONE, { marker: "x", passed: "a", failed: "b" }]))).toEqual({ status: "ok", rules: [ONE, { marker: "x", passed: ["a"], failed: ["b"] }] });
  });

  it.each(["", "{", "[]", "null", "1", "{}", '{"marker":"x"}', '{"marker":" ","passed":"a","failed":"b"}', '{"marker":"x","passed":[],"failed":"b"}', '{"marker":"x","passed":[1],"failed":"b"}', JSON.stringify({ ...ONE, marker: "x".repeat(300) })])("sai dạng: %j", (t) => expect(parseHookSetting(t)).toMatchObject({ status: "invalid" }));

  it("mẫu trong lời hướng dẫn dùng được", () => {
    expect(parseHookSetting(/\{ "marker".*\}/.exec(hookSettingHelp("json"))?.[0] ?? "")).toEqual(OK);
  });

  it("không có file là chưa khai; đọc được UTF-8 có BOM và UTF-16 của Windows", async () => {
    expect(await readHookSetting(home)).toEqual({ status: "none" });
    expect(await readHookSetting(path.join(home, "khong-co"))).toEqual({ status: "none" });
    const text = JSON.stringify(ONE);
    for (const bytes of [Buffer.from(text), Buffer.from(`\ufeff${text}`), Buffer.from(`\ufeff${text}`, "utf16le")]) {
      await writeFile(file(), bytes);
      expect(await readHookSetting(home)).toEqual(OK);
    }
    await writeFile(file(), Buffer.concat([Buffer.from('{"marker":"'), Buffer.from([0x8e, 0xc0]), Buffer.from('"}')]));
    expect(await readHookSetting(home)).toEqual({ status: "invalid", reason: "encoding" });
    await writeFile(file(), " ".repeat(70_000));
    expect(await readHookSetting(home)).toEqual({ status: "invalid", reason: "too_large" });
  });

  it("xoá file mẫu thì file khai vẫn còn", async () => {
    await writeFile(file(), JSON.stringify(ONE));
    const o = new HomeScanOutput(home);
    await o.write("samples-wsl-0a1b2c-20261227T031000.md", "x");
    expect(await o.clear()).toBe(1);
    expect(await readHookSetting(home)).toEqual(OK);
  });
});
