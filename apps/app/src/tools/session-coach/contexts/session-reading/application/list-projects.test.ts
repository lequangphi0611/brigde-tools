import { describe, expect, it } from "vitest";
import { FakeSessionFiles } from "../../../test-harness/fake-session-files.ts";
import { parseSessionSource } from "../domain/session-source.ts";
import { SessionLog } from "../domain/testing/session-log.ts";
import { metadata } from "../domain/testing/transcript-samples.ts";
import { ListSessionProjects } from "./list-projects.ts";
import { ReadSessionSource } from "./read-session-source.ts";

const S = (n: number): string => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const log = (n: number, cwd: string): string => new SessionLog(S(n), n, { cwd }).user().text();
async function list(files: FakeSessionFiles, sinceMs = 0) {
  files.chunkBytes = 65_536;
  const source = parseSessionSource("/r/projects", "linux");
  if (!source.ok) throw new Error(source.reason);
  return new ListSessionProjects(files, new ReadSessionSource(files, () => 0)).run(source.source, { sinceMs, signal: new AbortController().signal });
}

describe("tìm dự án có session để admin đánh dấu (203 AC-1)", () => {
  it("lấy thư mục gốc của dự án dù session mở ở thư mục con; mới dùng nhất đứng trước; chỉ tính session gần đây", async () => {
    const files = new FakeSessionFiles()
      .file(`/r/projects/-w-app/${S(1)}.jsonl`, log(1, "/w/app/packages/x"), 100)
      .file(`/r/projects/-w-app/${S(2)}.jsonl`, log(2, "/w/app"), 200)
      .file(`/r/projects/-w-app/${S(3)}.jsonl`, log(3, "/w/app"), 5)
      .file(`/r/projects/-w-web-shop/${S(4)}.jsonl`, log(4, "/w/web-shop"), 300)
      .file(`/r/projects/-w-old/${S(5)}.jsonl`, log(5, "/w/old"), 5);
    expect(await list(files, 50)).toEqual({ projects: [{ folder: "/w/web-shop", sessions: 1, lastWritten: 300 }, { folder: "/w/app", sessions: 2, lastWritten: 200 }], unknown: 0 });
    expect(files.calls.filter((c) => c.startsWith("read")).join()).not.toContain("-w-old");
  });

  it("file không có thư mục làm việc thì thử file khác; không file nào có thì đếm là chưa rõ", async () => {
    const files = new FakeSessionFiles()
      .file(`/r/projects/-w-app/${S(1)}.jsonl`, log(1, "/w/app"), 1)
      .file(`/r/projects/-w-app/${S(2)}.jsonl`, `${metadata("summary")}\n`, 2)
      .file(`/r/projects/-w-x/${S(3)}.jsonl`, `${metadata("summary")}\n`, 2)
      .file(`/r/projects/-w-y/ghi-chu.txt`, "x", 2);
    expect(await list(files)).toMatchObject({ projects: [{ folder: "/w/app", sessions: 2 }], unknown: 1 });
  });

  it("một thư mục không mở được thì vẫn có các dự án khác; cả nguồn không có thì báo lỗi", async () => {
    const files = new FakeSessionFiles().file(`/r/projects/-w-app/${S(1)}.jsonl`, log(1, "/w/app")).directory("/r/projects/-w-khoa").fail("/r/projects/-w-khoa", "no_access");
    expect(await list(files)).toMatchObject({ projects: [{ folder: "/w/app" }], unknown: 1 });
    await expect(list(new FakeSessionFiles())).rejects.toMatchObject({ code: "not_found" });
  });
});
