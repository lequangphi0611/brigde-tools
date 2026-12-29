import { mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CoachFolder, OUTPUT_DIR } from "./coach-folder.ts";
import { REVIEW_FILES, SESSIONS_FILE, STATE_FILE, findingsFile, kept, previewFile, recordFile } from "./session-review/review-record.ts";
import { SETUP_FILE } from "./session-review/setup-file.ts";

let home = "";
beforeEach(async () => void (home = await mkdtemp(path.join(tmpdir(), "coach-folder-"))));
afterEach(() => rm(home, { recursive: true, force: true }));
const text = async (f: CoachFolder, name: string): Promise<string | null> => {
  const b = await f.read(name);
  return b === null ? null : new TextDecoder().decode(b);
};

describe("CoachFolder: file của session-review (203 AC-3, AC-10); phần ghi đã có test ở 201", () => {
  it("đọc lại đúng thứ đã ghi; chưa có thì null", async () => {
    const f = new CoachFolder(home, REVIEW_FILES);
    expect([await text(f, SETUP_FILE), await f.names()]).toEqual([null, []]);
    await f.write(SETUP_FILE, "xin chào");
    expect(await text(f, SETUP_FILE)).toBe("xin chào");
  });

  it("chỉ thấy và chỉ xoá file của mình; giữ cài đặt và sổ ghi", async () => {
    const f = new CoachFolder(home, REVIEW_FILES);
    const mine = [previewFile("0a1b2c3d"), recordFile("0a1b2c3d"), findingsFile("0a1b2c3d"), SESSIONS_FILE, STATE_FILE, SETUP_FILE];
    for (const n of mine) await f.write(n, "x");
    await writeFile(path.join(home, OUTPUT_DIR, "samples-wsl-0a1b2c.md"), "của lệnh kia");
    expect(await f.names()).toEqual([...mine].sort());
    expect(await f.clear(kept)).toBe(4);
    expect(await readdir(path.join(home, OUTPUT_DIR))).toEqual([SETUP_FILE, STATE_FILE, "samples-wsl-0a1b2c.md"].sort());
  });

  it("tên lạ bị từ chối cả khi đọc; thư mục là liên kết thì không liệt kê, không xoá", async () => {
    const f = new CoachFolder(home, REVIEW_FILES);
    for (const n of ["../x", "review-0a1b2c3d.md/../../x", "review-zz.md"]) await expect(f.read(n)).rejects.toThrow();
    await symlink(home, path.join(home, OUTPUT_DIR));
    await expect(f.names()).rejects.toThrow();
    await expect(f.clear()).rejects.toThrow();
  });
});
