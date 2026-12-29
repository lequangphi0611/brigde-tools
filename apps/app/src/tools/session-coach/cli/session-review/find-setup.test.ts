import { describe, expect, it } from "vitest";
import { SessionLog } from "../../contexts/session-reading/domain/testing/session-log.ts";
import { FakeDistroStatus } from "../../test-harness/fake-distro-status.ts";
import { FakeSessionFiles } from "../../test-harness/fake-session-files.ts";
import { findSetup } from "./find-setup.ts";

const S = (n: number): string => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const log = (n: number, cwd: string): string => new SessionLog(S(n), n, { cwd }).user().text();
const find = (files: FakeSessionFiles, distros = new FakeDistroStatus(), o: { platform?: string; home?: string; configDir?: string } = {}) => {
  files.chunkBytes = 65_536;
  return findSetup(files, distros, { platform: "win32", home: "C:\\Users\\an", configDir: null, sinceMs: 0, signal: new AbortController().signal, now: () => 0, ...o });
};

describe("tự tìm nguồn và dự án (203 AC-1)", () => {
  it("Windows và mọi người dùng trong distro đang chạy; distro tắt thì không đụng tới", async () => {
    const files = new FakeSessionFiles()
      .file(`C:/Users/an/.claude/projects/C--viec-app/${S(1)}.jsonl`, log(1, "C:\\viec\\app"), 10)
      .file(`//wsl.localhost/Ubuntu/home/an/.claude/projects/-home-an-shop/${S(2)}.jsonl`, log(2, "/home/an/shop"), 20)
      .directory("//wsl.localhost/Ubuntu/home/khong-dung-claude")
      .file(`//wsl.localhost/Ubuntu/root/.claude/projects/-srv-x/${S(3)}.jsonl`, log(3, "/srv/x"), 30);
    const distros = new FakeDistroStatus();
    distros.states.set("Ubuntu", "running").set("Debian", "stopped").set("docker-desktop", "running");
    const r = await find(files, distros);
    expect(r.counts).toEqual({ sources: 3, projects: 3, unknown: 0, stopped: 1, failed: 0 });
    expect(r.content.sources).toEqual([{ on: true, path: "C:/Users/an/.claude/projects" }, { on: true, path: "//wsl.localhost/Ubuntu/home/an/.claude/projects" }, { on: true, path: "//wsl.localhost/Ubuntu/root/.claude/projects" }]);
    expect(r.content.projects.map((p) => [p.path, p.on])).toEqual([["/srv/x", false], ["/home/an/shop", false], ["C:\\viec\\app", false]]);
    expect(r.content.notes?.join()).toContain("Debian đang tắt");
    expect(files.calls.join()).not.toMatch(/Debian|docker/);
  });

  it("CLAUDE_CONFIG_DIR đi trước; cùng một chỗ thì chỉ tính một lần; máy không phải Windows thì không hỏi WSL", async () => {
    const files = new FakeSessionFiles().file(`/home/an/.claude/projects/-w-app/${S(1)}.jsonl`, log(1, "/w/app")).file(`/cfg/projects/-w-app/${S(2)}.jsonl`, log(2, "/w/app"));
    const distros = new FakeDistroStatus();
    const r = await find(files, distros, { platform: "linux", home: "/home/an", configDir: "/cfg" });
    expect(r.content.sources.map((s) => s.path)).toEqual(["/cfg/projects", "/home/an/.claude/projects"]);
    expect(r.content.projects).toMatchObject([{ path: "/w/app", about: expect.stringMatching(/^2 session/) as string }]);
    expect(distros.asked).toEqual([]);
    expect((await find(files, distros, { platform: "linux", home: "/home/an", configDir: "/home/an/.claude" })).counts.sources).toBe(1);
  });

  it("một nguồn không đọc được thì đếm và đi tiếp; không có gì thì vẫn trả file cài đặt", async () => {
    const files = new FakeSessionFiles().directory("C:/Users/an/.claude/projects").fail("C:/Users/an/.claude/projects", "no_access").directory("//wsl.localhost/Ubuntu/root/.claude/projects").fail("//wsl.localhost/Ubuntu/root/.claude/projects", "no_access");
    const distros = new FakeDistroStatus();
    distros.states.set("Ubuntu", "running");
    // `/root` không xem được là chuyện thường, không phải lỗi.
    expect((await find(files, distros)).counts).toEqual({ sources: 0, projects: 0, unknown: 0, stopped: 0, failed: 1 });
    expect((await find(new FakeSessionFiles())).counts.failed).toBe(0);
  });

  it("mở Claude Code ở chính thư mục người dùng thì không đưa vào danh sách dự án", async () => {
    const files = new FakeSessionFiles().file(`C:/Users/an/.claude/projects/C--Users-an/${S(1)}.jsonl`, log(1, "C:\\Users\\an"));
    expect((await find(files)).content.projects).toEqual([]);
  });
});
