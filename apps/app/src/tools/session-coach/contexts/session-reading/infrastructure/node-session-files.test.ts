import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONTRACT_CONTENT, sessionFilesContract } from "../../../shared/ports/testing/session-files.contract.ts";
import { FakeSessionFiles } from "../../../test-harness/fake-session-files.ts";
import { NodeSessionFiles, READ_CHUNK_BYTES, within } from "./node-session-files.ts";

const temp = () => mkdtemp(path.join(tmpdir(), "session-files-"));

sessionFilesContract("NodeSessionFiles", async () => {
  const root = await temp();
  await mkdir(path.join(root, "p1"));
  await mkdir(path.join(root, "empty"));
  await mkdir(path.join(root, "p1-target"));
  await writeFile(path.join(root, "p1", "a.jsonl"), CONTRACT_CONTENT);
  // Junction tạo được trên Windows mà không cần quyền admin; hệ khác bỏ qua tham số này.
  await symlink(path.join(root, "p1-target"), path.join(root, "p1", "l.jsonl"), "junction");
  await rm(path.join(root, "p1-target"), { recursive: true });
  return { files: new NodeSessionFiles(), at: (...n) => path.join(root, ...n), cleanup: () => rm(root, { recursive: true, force: true }) };
});

sessionFilesContract("FakeSessionFiles", async () => ({
  files: new FakeSessionFiles().file("/root/p1/a.jsonl", CONTRACT_CONTENT).link("/root/p1/l.jsonl").directory("/root/empty"),
  at: (...n) => ["/root", ...n].join("/"),
  cleanup: async () => {},
}));

describe("NodeSessionFiles", () => {
  it("đọc file dài hơn một khối, đúng từng byte", async () => {
    const root = await temp();
    try {
      const file = path.join(root, "a.jsonl");
      const content = Buffer.alloc(READ_CHUNK_BYTES * 2 + 17, 0);
      for (let i = 0; i < content.length; i++) content[i] = i % 251;
      await writeFile(file, content);
      const parts: Buffer[] = [];
      for await (const c of new NodeSessionFiles().read(file, { timeoutMs: 5_000 })) parts.push(Buffer.from(c));
      expect(parts.length).toBeGreaterThan(1);
      expect(Buffer.concat(parts).equals(content)).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("quá hạn thành timeout; kết quả tới muộn được trao để dọn (200 AC-8)", async () => {
    let finish: (v: string) => void = () => {};
    const late: string[] = [];
    await expect(within(new Promise<string>((r) => (finish = r)), 5, (v) => late.push(v))).rejects.toMatchObject({ code: "timeout", message: "timeout" });
    finish("muộn");
    await Promise.resolve();
    expect(late).toEqual(["muộn"]);
  });

  it("xong thao tác thì không còn gì chờ", async () => {
    const files = new NodeSessionFiles();
    const work = files.list(tmpdir(), { timeoutMs: 5_000 });
    expect(files.hasPending()).toBe(true);
    await work;
    expect(files.hasPending()).toBe(false);
  });
});
