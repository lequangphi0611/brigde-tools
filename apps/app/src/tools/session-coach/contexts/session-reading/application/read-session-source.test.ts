import { describe, expect, it } from "vitest";
import { FakeSessionFiles } from "../../../test-harness/fake-session-files.ts";
import { jsonl, metadata, prompt, toolResult, toolUse, typedPrompt } from "../domain/testing/transcript-samples.ts";
import { parseSessionSource, type SessionSource } from "../domain/session-source.ts";
import { ReadSessionSource, type EventContext, type ReadOptions, type SeenLine } from "./read-session-source.ts";
import type { SessionEvent } from "../domain/transcript-line.ts";

const ID = "0ea0bc14-4b3c-41b9-9d69-ccd1c5498598";
const source = (raw = "/r/projects", platform = "linux"): SessionSource => {
  const s = parseSessionSource(raw, platform);
  if (!s.ok) throw new Error(s.reason);
  return s.source;
};
function run(files: FakeSessionFiles, o: Partial<ReadOptions> & { now?: () => number; maxLineBytes?: number; source?: SessionSource } = {}) {
  const { now = () => 0, maxLineBytes, source: src = source(), ...rest } = o;
  return new ReadSessionSource(files, now, maxLineBytes).run(src, { sinceMs: 0, deadline: 60_000, signal: new AbortController().signal, ...rest });
}

describe("tìm file (200 AC-2)", () => {
  it("chỉ nhận session, subagent; đếm riêng bản orphaned, file lạ, liên kết; không vào thư mục khác", async () => {
    const files = new FakeSessionFiles()
      .file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("a")))
      .file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.orphaned-1.jsonl", jsonl(prompt("bỏ")))
      .file("/r/projects/p1/agent-cu.jsonl", jsonl(prompt("bỏ")))
      .file("/r/projects/p1/notes.txt", "x")
      .file("/r/projects/p1/data.jsonl", jsonl(metadata("ten-san-pham")))
      .file("/r/projects/p1/memory/m.jsonl", jsonl(prompt("bỏ")))
      .link("/r/projects/p1/lk.jsonl")
      .link("/r/projects/p2")
      .file(`/r/projects/p1/${ID}/subagents/agent-1.jsonl`, jsonl(prompt("bỏ")))
      .file(`/r/projects/p1/${ID}/subagents/workflows/w/agent-2.jsonl`, jsonl(prompt("bỏ")))
      .file(`/r/projects/p1/${ID}/subagents/workflows/w/journal.jsonl`, "x")
      .file(`/r/projects/p1/${ID}/tool-results/t.jsonl`, "x");
    const r = await run(files);
    expect(r).toMatchObject({ status: "ok", sessions: 1, prompts: { inferred: 1 }, files: { sessions: 1, subagents: 3, orphaned: 1, other: 2, links: 2, old: 0, failed: {} } });
    expect(files.calls.filter((c) => /memory|data\.jsonl|tool-results|orphaned|lk\.jsonl|p2/.test(c))).toEqual([]);
  });

  it("khai thư mục cấu hình thì vào projects bên trong", async () => {
    const files = new FakeSessionFiles().file("/r/history.jsonl", "x").file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("a")));
    expect(await run(files, { source: source("/r") })).toMatchObject({ status: "ok", sessions: 1 });
  });

  it("nối đường dẫn Windows bằng dấu gạch ngược", async () => {
    const files = new FakeSessionFiles().file("C:/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("a")));
    expect(await run(files, { source: source("C:\\r\\projects", "win32") })).toMatchObject({ sessions: 1 });
    expect(files.calls).toContain("read C:\\r\\projects\\p1\\aaaaaaaa-0000-4000-8000-000000000000.jsonl");
  });

  it("file sửa lần cuối trước khoảng ngày thì không mở", async () => {
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("a")), 5).file("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", jsonl(prompt("b")), 50);
    expect(await run(files, { sinceMs: 10 })).toMatchObject({ files: { sessions: 1, old: 1 } });
    expect(files.calls).not.toContain("read /r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl");
  });
});

describe("đọc nội dung", () => {
  it("file chính đọc trước file subagent: dòng trùng uuid vẫn là prompt ở file chính", async () => {
    const lines = jsonl(typedPrompt("một"), typedPrompt("hai"));
    const files = new FakeSessionFiles().file(`/r/projects/p1/${ID}.jsonl`, lines).file(`/r/projects/p1/${ID}/subagents/agent-1.jsonl`, lines);
    expect(await run(files)).toMatchObject({ sessions: 1, prompts: { marked: 2 }, lines: { copied: 2 } });
  });

  it("sự kiện theo thứ tự, kèm vị trí byte để lần sau đọc tiếp; không có dòng chép", async () => {
    const lines = [typedPrompt("một", { uuid: "x1" }), toolUse("t1", "Bash", { command: "ls" }), toolResult("t1", "ok")];
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(...lines)).file("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", jsonl(lines[0] ?? ""));
    const seen: Array<[SessionEvent["kind"], EventContext]> = [];
    const r = await run(files, { onEvent: (e, c) => void seen.push([e.kind, c]) });
    expect(seen.map(([k]) => k)).toEqual(["prompt", "claude_text", "tool_use", "tool_result"]);
    expect(seen[0]?.[1]).toMatchObject({ subagent: false, project: "p1", file: "/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", endOffset: Buffer.byteLength(lines[0] ?? "") + 1, header: { sessionId: "s-1", cwd: "/w/app", uuid: "x1" } });
    expect(r.lines.copied).toBe(1);
  });

  it("onMessage: mọi dòng hội thoại, kể cả dòng Claude chỉ nói; trước sự kiện của dòng đó; không có dòng phụ, dòng chép (211)", async () => {
    const said = JSON.stringify({ type: "assistant", uuid: "s1", message: { content: [{ type: "text", text: "x" }] } });
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(typedPrompt("một"), said, said, metadata("summary"), toolUse("t1", "Read", {})));
    const seen: string[] = [];
    await run(files, { onMessage: (from) => void seen.push(from), onEvent: (e) => void seen.push(e.kind) });
    expect(seen).toEqual(["user", "prompt", "assistant", "claude_text", "assistant", "claude_text", "tool_use"]);
  });

  it("onLine: mọi dòng, kể cả dòng cũ, dòng chép, dòng loại lạ; dòng hỏng, quá dài, đuôi ghi dở là null (212)", async () => {
    const old = typedPrompt("cũ", { timestamp: "2020-01-01T00:00:00.000Z", cwd: "/w/cu" });
    const twice = typedPrompt("chép", { uuid: "same", cwd: "/w/chep" });
    const text = `${jsonl(old, twice, twice, metadata("loai-moi", { cwd: "/w/la" }), metadata("summary"), "{hỏng", "x".repeat(5_000), typedPrompt("cuối"))}{"type":"us`;
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", text);
    const seen: Array<string | null> = [];
    const source = parseSessionSource("/r/projects", "linux");
    if (!source.ok) throw new Error(source.reason);
    const onLine = (l: SeenLine | null): void => void seen.push(l === null ? null : `${l.header.cwd ?? "-"} ${l.spoken}`);
    const r = await new ReadSessionSource(files, () => 0, 2_000).run(source.source, { sinceMs: Date.parse("2025-01-01T00:00:00Z"), deadline: 1_000, signal: new AbortController().signal, onLine });
    expect(r.lines).toMatchObject({ tooLong: 1, badJson: 1, partialTails: 1 });
    expect(seen).toEqual(["/w/cu true", "/w/chep true", "/w/chep true", "/w/la false", "- false", null, null, "/w/app true", null]);
  });

  it("dòng cuối đang ghi dở không phải dòng hỏng; trọn vẹn mà thiếu xuống dòng thì vẫn tính (AC-7)", async () => {
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", `${jsonl(prompt("a"))}{"type":"us`).file("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", prompt("b"));
    expect((await run(files)).lines).toMatchObject({ total: 2, messages: 2, badJson: 0, partialTails: 1 });
  });

  it("dòng quá dài bị bỏ và đếm (AC-7)", async () => {
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("x".repeat(2000)), prompt("b")));
    expect((await run(files, { maxLineBytes: 1000 })).lines).toMatchObject({ total: 2, tooLong: 1, messages: 1 });
  });

  it("dòng trống bị bỏ qua", async () => {
    expect((await run(new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", `\n${jsonl(prompt("a"))}\n`))).lines.total).toBe(1);
  });
});

describe("trạng thái nguồn (200 AC-8, AC-10)", () => {
  const one = () => new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("a"), prompt("b")));

  it.each(["not_found", "no_access", "timeout", "io_error"] as const)("mở nguồn lỗi %s", async (code) => {
    expect(await run(one().fail("/r/projects", code))).toMatchObject({ status: code, sessions: 0 });
  });

  it("không có file, hoặc chỉ có file cũ: empty", async () => {
    expect((await run(new FakeSessionFiles().directory("/r/projects/p1"))).status).toBe("empty");
    expect((await run(new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", "x", 1), { sinceMs: 5 })).status).toBe("empty");
  });

  it("có dòng mà không nhận ra dòng hội thoại nào: unrecognized; chỉ toàn dòng phụ đã biết thì không", async () => {
    expect((await run(new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(metadata("moi"), "rác")))).status).toBe("unrecognized");
    expect((await run(new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(metadata("summary"))))).status).toBe("ok");
  });

  it("định dạng đổi hẳn vẫn là unrecognized khi có dòng cũ hơn khoảng ngày, dòng chép, hay file hỏng", async () => {
    const odd = (uuid: string, timestamp: string) => metadata("human", { uuid, timestamp });
    const files = new FakeSessionFiles()
      .file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(odd("1", "2026-01-01T00:00:00Z"), odd("2", "2026-12-20T00:00:00Z"), odd("2", "2026-12-20T00:00:00Z")))
      .file("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", "x")
      .fail("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", "io_error");
    expect((await run(files, { sinceMs: Date.parse("2026-12-01") })).status).toBe("unrecognized");
  });

  it.each([metadata("human"), JSON.stringify({ type: "user" })])("session cũ đọc được nhưng mọi dòng mới đều lạ: unrecognized (%s)", async (odd) => {
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("cũ", { timestamp: "2026-01-01T00:00:00Z" }), odd, odd));
    expect((await run(files, { sinceMs: Date.parse("2026-12-01") })).status).toBe("unrecognized");
  });

  it("dòng cũ nhận ra được, một dòng phụ lạ lẫn trong dòng phụ đã biết thì không phải unrecognized", async () => {
    const files = new FakeSessionFiles().file("/r/projects/p1/aaaaaaaa-0000-4000-8000-000000000000.jsonl", jsonl(prompt("cũ", { timestamp: "2026-01-01T00:00:00Z" }), metadata("summary"), metadata("moi")));
    expect((await run(files, { sinceMs: Date.parse("2026-12-01") })).status).toBe("ok");
  });

  it("một file hay một thư mục dự án hỏng thì đọc tiếp phần còn lại, status partial", async () => {
    const files = one().file("/r/projects/p1/dddddddd-0000-4000-8000-000000000000.jsonl", "x").file("/r/projects/p0/eeeeeeee-0000-4000-8000-000000000000.jsonl", "x").fail("/r/projects/p1/dddddddd-0000-4000-8000-000000000000.jsonl", "io_error").fail("/r/projects/p0", "no_access");
    expect(await run(files)).toMatchObject({ status: "partial", sessions: 1, files: { failed: { io_error: 1, no_access: 1 } } });
  });

  it("hết giờ ở một file thì dừng nguồn, giữ số đã đếm", async () => {
    const files = one().file("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", jsonl(prompt("b"))).file("/r/projects/p1/cccccccc-0000-4000-8000-000000000000.jsonl", jsonl(prompt("c"))).fail("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", "timeout");
    expect(await run(files)).toMatchObject({ status: "timeout", sessions: 1, files: { failed: { timeout: 1 } } });
    expect(files.calls.some((c) => c.includes("cccccccc-0000-4000-8000-000000000000"))).toBe(false);
  });

  it("quá trần thời gian giữa file: deadline kèm số đã đếm", async () => {
    let t = 0;
    const files = one();
    files.chunkBytes = 100_000;
    files.beforeChunk = () => void (t = 60_000);
    expect(await run(files, { now: () => t })).toMatchObject({ status: "deadline", lines: { messages: 2 }, bytes: expect.any(Number) as number });
    expect((await run(files, { now: () => t, deadline: 1 })).bytes).toBe(0);
    t = 0;
    expect((await run(files, { now: () => t })).bytes).toBeGreaterThan(300);
  });

  it("bấm dừng: aborted, không thao tác thêm", async () => {
    const c = new AbortController();
    const files = one().file("/r/projects/p1/bbbbbbbb-0000-4000-8000-000000000000.jsonl", jsonl(prompt("b")));
    files.beforeChunk = () => c.abort();
    expect((await run(files, { signal: c.signal })).status).toBe("aborted");
    expect(files.calls.some((x) => x.includes("bbbbbbbb-0000-4000-8000-000000000000"))).toBe(false);
  });

  it("lỗi lập trình không bị nuốt thành mã", async () => {
    await expect(run(one(), { onEvent: () => { throw new TypeError("x"); } })).rejects.toThrow(TypeError);
  });

  it("đo thời gian liệt kê và đọc riêng, cộng byte", async () => {
    let t = 0;
    const r = await run(one(), { now: () => t++, deadline: 1_000 });
    expect(r.listMs).toBeGreaterThan(0);
    expect(r.readMs).toBeGreaterThan(0);
    expect(r.bytes).toBeGreaterThan(300);
  });
});
