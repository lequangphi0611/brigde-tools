import { describe, expect, it } from "vitest";
import { SessionFileError, type SessionFiles } from "../session-files.port.ts";

/** Cây file mà mỗi bản cài phải dựng được: `root/p1/a.jsonl` (nội dung cho trước), thư mục rỗng `root/empty`, liên kết `root/p1/l.jsonl`. */
export interface SessionFilesFixture {
  readonly files: SessionFiles;
  /** Nối các phần tên dưới `root`. */
  at(...names: string[]): string;
  cleanup(): Promise<void>;
}

const OPTIONS = { timeoutMs: 5_000 };
export const CONTRACT_CONTENT = "một\nhai\n";

/** Hợp đồng chung của `SessionFiles`, chạy cho cả fake và adapter thật. */
export function sessionFilesContract(name: string, setup: () => Promise<SessionFilesFixture>): void {
  describe(`hợp đồng SessionFiles: ${name}`, () => {
    const using = async (body: (f: SessionFilesFixture) => Promise<void>) => {
      const f = await setup();
      try {
        await body(f);
      } finally {
        await f.cleanup();
      }
    };
    const codeOf = async (work: Promise<unknown>): Promise<string> => {
      const e = await work.then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(SessionFileError);
      expect((e as Error).message).toBe((e as SessionFileError).code);
      return (e as SessionFileError).code;
    };
    const readAll = async (f: SessionFilesFixture, path: string): Promise<string> => {
      const parts: Uint8Array[] = [];
      for await (const c of f.files.read(path, OPTIONS)) parts.push(c.slice());
      return Buffer.concat(parts).toString("utf8");
    };

    it("liệt kê một mức, sắp theo tên, phân biệt file, thư mục, liên kết", () =>
      using(async (f) => {
        expect(await f.files.list(f.at(), OPTIONS)).toEqual([{ name: "empty", kind: "directory" }, { name: "p1", kind: "directory" }]);
        expect(await f.files.list(f.at("p1"), OPTIONS)).toEqual([{ name: "a.jsonl", kind: "file" }, { name: "l.jsonl", kind: "link" }]);
        expect(await f.files.list(f.at("empty"), OPTIONS)).toEqual([]);
      }));

    it("đọc trọn file; info cho cỡ và giờ sửa", () =>
      using(async (f) => {
        expect(await readAll(f, f.at("p1", "a.jsonl"))).toBe(CONTRACT_CONTENT);
        const info = await f.files.info(f.at("p1", "a.jsonl"), OPTIONS);
        expect(info.size).toBe(Buffer.byteLength(CONTRACT_CONTENT));
        expect(info.mtimeMs).toBeGreaterThan(0);
      }));

    it("không có, hoặc liệt kê một file: not_found, lỗi không mang đường dẫn", () =>
      using(async (f) => {
        expect(await codeOf(f.files.list(f.at("none"), OPTIONS))).toBe("not_found");
        expect(await codeOf(f.files.list(f.at("p1", "a.jsonl"), OPTIONS))).toBe("not_found");
        expect(await codeOf(f.files.info(f.at("none"), OPTIONS))).toBe("not_found");
        expect(await codeOf(readAll(f, f.at("none")))).toBe("not_found");
      }));

    it("dừng giữa chừng khi đang đọc không ném lỗi", () =>
      using(async (f) => {
        for await (const _ of f.files.read(f.at("p1", "a.jsonl"), OPTIONS)) break;
      }));
  });
}
