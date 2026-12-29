import { describe, expect, it } from "vitest";
import { FolderNames, ProjectAccess, parseAllowedProject, type AccessRefusal } from "./project-access.ts";
import { parseTranscriptLine, type SessionEvent } from "./transcript-line.ts";
import { metadata, toolUse, typedPrompt } from "./testing/transcript-samples.ts";

const ID = "00000001-0000-4000-8000-000000000000";
const FILE = `/r/projects/-w-app/${ID}.jsonl`;
const segments = (raw: string): readonly string[] => {
  const p = parseAllowedProject(raw);
  if (!p.ok) throw new Error(p.reason);
  return p.segments;
};
const seen = (line: string) => {
  const l = parseTranscriptLine(line, false);
  if (l.kind === "bad_json") return null;
  const events: readonly SessionEvent[] = l.kind === "message" || l.kind === "metadata" ? l.events : [];
  return { header: l.header, spoken: l.kind === "message" || l.kind === "bad_shape" || events.length > 0, broken: l.kind === "bad_shape", events, files: l.kind === "metadata" ? (l.files ?? []) : [] };
};
const base = { sessionId: ID, cwd: "/w/app" };
function verdict(lines: readonly string[], o: { allowed?: readonly string[]; project?: string; file?: string; also?: ReadonlyArray<readonly [string, string]> } = {}): AccessRefusal | null {
  const a = new ProjectAccess((o.allowed ?? ["/w/app"]).map(segments));
  for (const l of lines) a.take(seen(l), { project: o.project ?? "-w-app", file: o.file ?? FILE });
  for (const [line, project] of o.also ?? []) a.take(seen(line), { project, file: `/r/projects/${project}/00000009-0000-4000-8000-000000000000.jsonl` });
  return a.refusalOf(ID);
}

describe("dự án được phép (212 AC-1)", () => {
  it("nhận đường dẫn Linux, Mac, Windows, Git Bash, WSL nhìn từ Windows", () => {
    expect(segments("/home/ten/work/app/")).toEqual(["home", "ten", "work", "app"]);
    expect(segments("C:\\Users\\Ten\\App")).toEqual(["c:", "users", "ten", "app"]);
    expect(segments("/c/Users/Ten/App")).toEqual(["c:", "users", "ten", "app"]);
    expect(segments("//wsl.localhost/Ubuntu/home/ten/app")).toEqual(["home", "ten", "app"]);
    expect(segments("\\\\wsl$\\Ubuntu\\home\\ten\\app")).toEqual(["home", "ten", "app"]);
  });

  it.each([
    ["", "not_absolute"], ["app", "not_absolute"], ["~/app", "not_absolute"], ["//may-khac/chung/app", "not_absolute"], ["/w/../app", "dot_segment"],
    ["/", "too_broad"], ["/home", "too_broad"], ["/home/ten", "too_broad"], ["/Users/ten", "too_broad"], ["C:\\", "too_broad"], ["C:\\Users\\ten", "too_broad"], ["/root", "too_broad"], ["/mnt/c/Users/ten", "too_broad"], ["/mnt/c", "too_broad"], ["//wsl.localhost/Ubuntu/home/ten", "too_broad"],
  ])("từ chối %s: %s", (raw, reason) => expect(parseAllowedProject(raw)).toEqual({ ok: false, reason }));

  it("không khai gì thì không session nào được phép", () => expect(verdict([typedPrompt("x", base)], { allowed: [] })).toBe("no_project_allowed"));

  it("mọi dòng trong dự án, kể cả thư mục con và worktree của Claude Code", () => {
    expect(verdict([typedPrompt("x", base), typedPrompt("x", { ...base, cwd: "/w/app/src" }), typedPrompt("x", { ...base, cwd: "/w/app/.claude/worktrees/a" })])).toBeNull();
    expect(verdict([typedPrompt("x", base)], { project: "-w-app--claude-worktrees-a" })).toBeNull();
  });

  it("một dòng ở nơi khác là loại cả session: thư mục cùng tiền tố, thư mục cha, dòng phụ, dòng loại lạ, dòng cũ", () => {
    for (const cwd of ["/w/app-khach", "/w", "/w/app/../khach"]) expect(verdict([typedPrompt("x", base), typedPrompt("x", { ...base, cwd })])).toBe("other_project");
    expect(verdict([typedPrompt("x", base), metadata("system", { ...base, cwd: "/w/khach" })])).toBe("other_project");
    expect(verdict([typedPrompt("x", base), metadata("loai-moi", { ...base, cwd: "/w/khach" })])).toBe("other_project");
    expect(verdict([typedPrompt("x", base)], { project: "-w-khach" })).toBe("other_project");
  });

  it("dòng chép từ session khác tính cho cả file chứa nó", () => {
    expect(verdict([typedPrompt("x", base), typedPrompt("x", { sessionId: "00000002-0000-4000-8000-000000000000", cwd: "/w/khach" })])).toBe("other_project");
  });

  it("dòng hội thoại không ghi thư mục, dòng hỏng: không kiểm được nên loại; dòng phụ không ghi thư mục thì bỏ qua", () => {
    expect(verdict([typedPrompt("x", base), typedPrompt("x", { ...base, cwd: undefined })])).toBe("folder_unknown");
    expect(verdict([typedPrompt("x", base), "{hỏng"])).toBe("not_fully_read");
    expect(verdict([typedPrompt("x", base), metadata("summary", { summary: "x" })])).toBeNull();
  });

  it("file agent không được mở", () => {
    const a = new ProjectAccess([segments("/w/app")]);
    a.take(seen(typedPrompt("x", base)), { project: "-w-app", file: FILE });
    a.unread(`/r/projects/-w-app/${ID}/subagents/agent-cu.jsonl`, "-w-app", null);
    expect(a.refusalOf(ID)).toBe("not_fully_read");
  });

  it.each([
    ["Read", { file_path: "/w/khach/gia.ts" }], ["Edit", { file_path: "../khach/gia.ts" }], ["Grep", { pattern: "x", path: "/w" }], ["Read", { file_path: "/home/ten/.claude/projects/-w-khach/x.jsonl" }],
    ["Bash", { command: "cd /w/khach && ls" }], ["Bash", { command: 'git -C "../khach" log' }], ["Bash", { command: "pnpm i\ncd ../khach\nls" }],
  ])("làm việc ngoài dự án: %s %o", (tool, input) => expect(verdict([typedPrompt("x", base), toolUse("t", tool, input, base)])).toBe("outside_file"));

  it("lệnh nhắc tới thư mục của dự án khác có trong nguồn, hoặc thư mục chứa nó", () => {
    const also = [[typedPrompt("x", { cwd: "/home/ten/work/khach", sessionId: "s" }), "-home-ten-work-khach"]] as const;
    const at = { ...base, cwd: "/home/ten/work/app" };
    const run = (command: string) => verdict([toolUse("t", "Bash", { command }, at)], { allowed: ["/home/ten/work/app"], project: "-home-ten-work-app", also });
    expect(run("cat ../khach/a.ts")).toBe("outside_file");
    expect(run("diff a.ts /home/ten/work/khach/a.ts")).toBe("outside_file");
    expect(run("grep -r gia ~/work")).toBe("outside_file");
    expect(run("curl localhost/api/users -o /tmp/x && cat /etc/hosts ~/.bashrc ./a.ts")).toBeNull();
  });

  it.each([
    ["Read", { file_path: "/tmp/x" }], ["Read", { file_path: "/home/ten/.claude/plans/a.md" }], ["Read", { file_path: "src/a.ts" }], ["Bash", { command: "cd src && ls" }], ["Bash", { command: "cd /tmp && ls" }], ["Bash", { command: "cd $DIR" }], ["Grep", { pattern: "/w/khach" }],
  ])("không phải ra ngoài dự án: %s %o", (tool, input) => expect(verdict([typedPrompt("x", base), toolUse("t", tool, input, base)])).toBeNull());

  describe("chuỗi lệnh đi qua nhiều thư mục", () => {
    const also = [[typedPrompt("x", { cwd: "/home/ten/work/khach", sessionId: "s" }), "-home-ten-work-khach"]] as const;
    const at = { ...base, cwd: "/home/ten/work/app" };
    const run = (command: string) => verdict([toolUse("t", "Bash", { command }, at)], { allowed: ["/home/ten/work/app"], project: "-home-ten-work-app", also });

    it.each([
      "cd src && cat ../../khach/a.ts", "pushd ../khach; ls; popd", "cd $HOME/work/khach && ls", 'cat "$HOME/work/khach/a.ts"', "git --git-dir=/home/ten/work/khach/.git log", "pnpm --dir ../khach test", "(cd ~/work/khach && make)", "cp a.ts ../khach/", "tar czf /tmp/x.tgz -C /home/ten/work khach", "cat ~/.claude/history.jsonl", "ls ~/.claude/projects/-home-ten-work-khach",
      // Lần review thứ hai
      "grep -rn gia ..", "find ~ -name '*.ts'", "grep -r gia $HOME", "(cd src && pnpm build); cat ../khach/a.ts", "docker compose up -d; cd ~/work/moi && git log", "cat ~/.ssh/config; git -C ~/work/moi log", "docker run -v ~/work/moi:/x img",
      "cat /mnt/d/work/moi/a.ts", "type D:\\work\\moi\\a.ts", "Set-Location -Path D:\\work\\moi", "cat $PWD/../khach/a.ts", 'cd "$(git rev-parse --show-toplevel)" && cat ../khach/a.ts', "cat '/home/ten/work/app cu/a.ts'",
      'cd "$HOME"/work/khach && ls', 'cd "$PWD"/../khach && ls', 'cd "$(git rev-parse --show-toplevel)"/../khach && ls', 'cat "$PWD"/../khach/a.ts', "cd -- ../khach", "cd -P ../khach", "cd 2>/dev/null ../khach", "bash <<'EOF'\ncd ~/work/moi && make\nEOF",
    ])("ra ngoài: %s", (c) => expect(run(c)).toBe("outside_file"));

    it.each([
      "cd src && cat ../package.json", "cd src/a && ls ../.. && cd ..", "cd apps/web && node ../../scripts/x.js", "pushd src; popd; ls ..//app/src", 'rg "../khac" src', 'sed -i "s#/api/v1#/api/v2#" a.ts', "docker run -w /srv/x img sh -c 'cd /srv/x && ls'", "ssh may 'cd /srv/kho && ls'", "ls ~/.claude/projects/-home-ten-work-app/memory", "cd - && ls", "cd && ls", "cat ~/.gitconfig /etc/hosts",
      "ssh root@may 'cd /root/shop && docker compose up -d'", "ssh may 'ls /home/ubuntu/app'", "scp x deploy@may:/home/deploy/app/", "docker run -v $(pwd):/home/node/app img", "docker compose exec app ls /home/node/app/dist", 'grep -rn "/users/me/settings" src', "gh api /users/ten/repos/x",
      "cat > docs/a/spec.md <<'EOF'\nxem [ADR](../../adr/1.md)\nEOF\ncat docs/a/spec.md", "cat > deploy.sh <<'EOF'\ncd /var/www/site\nEOF", 'gh pr create --body "$(cat <<\'EOF\'\ncd /var/www/site && make\nEOF\n)"', "cmd /c npm test", "git commit -m 'đổi từ ../lib sang @/lib'", "cd -- src", "ls /private/var/folders/x", "~/go/bin/air", "/mnt/c/Windows/System32/clip.exe < a.txt", "(cd src && ls ..) && cat ./a.ts",
    ])("vẫn ở trong: %s", (c) => expect(run(c)).toBeNull());
  });

  it("lệnh người dùng tự chạy bằng ! cũng được xét", () => {
    expect(verdict([typedPrompt("<bash-input>cat ../khach/a.ts</bash-input>", base)])).toBe("outside_file");
    expect(verdict([typedPrompt("<bash-input>cat src/a.ts</bash-input>", base)])).toBeNull();
    expect(verdict([metadata("attachment", { ...base, attachment: { type: "queued_command", commandMode: "bash", prompt: "cat ../khach/a.ts" } })])).toBe("outside_file");
  });

  it("file agent cũ không mang id: chỉ loại session đã bắt đầu trước lần ghi cuối của nó", () => {
    const at = Date.parse("2026-12-20T00:00:00Z");
    const a = new ProjectAccess([segments("/w/app")]);
    a.take(seen(typedPrompt("x", { ...base, timestamp: new Date(at).toISOString() })), { project: "-w-app", file: FILE });
    a.unread("/r/projects/-w-app/agent-cu.jsonl", "-w-app", at - 1);
    expect(a.refusalOf(ID)).toBeNull();
    const b = new ProjectAccess([segments("/w/app")]);
    b.take(seen(typedPrompt("x", { ...base, timestamp: new Date(at).toISOString() })), { project: "-w-app", file: FILE });
    b.unread("/r/projects/-w-app/agent-cu.jsonl", "-w-app", at + 1);
    expect(b.refusalOf(ID)).toBe("not_fully_read");
  });

  it("dòng đọc được mà không hiểu nội dung, lệnh quá dài: không kiểm được", () => {
    expect(verdict([typedPrompt("x", base), JSON.stringify({ type: "user", ...base, message: { role: "user", content: 5 } })])).toBe("not_fully_read");
    expect(verdict([toolUse("t", "Bash", { command: `echo ${"a".repeat(100_001)}` }, base)])).toBe("not_fully_read");
  });

  it("đường dẫn trong lời gọi tool khác: Glob, notebook, tool bên thứ ba, file đính kèm", () => {
    const call = (tool: string, input: Record<string, unknown>) => verdict([toolUse("t", tool, input, { ...base, cwd: "/home/ten/app" })], { allowed: ["/home/ten/app"], project: "-home-ten-app" });
    expect(call("Glob", { pattern: "/home/ten/khach/**/*.ts" })).toBe("outside_file");
    expect(call("Glob", { pattern: "src/**/*.ts" })).toBeNull();
    expect(call("NotebookEdit", { notebook_path: "/home/ten/khach/a.ipynb" })).toBe("outside_file");
    expect(call("mcp__fs__read", { paths: ["/home/ten/khach/a.ts"] })).toBe("outside_file");
    expect(call("mcp__fs__read", { file: { path: "../khach/a.ts" } })).toBe("outside_file");
    expect(call("Grep", { pattern: "x", glob: "../khach/**" })).toBe("outside_file");
    expect(call("mcp__api__get", { path: "/users/1/orders" })).toBeNull();
    expect(call("mcp__api__get", { path: "/api/v1/orders", url: "https://x.example/a" })).toBeNull();
    const attached = metadata("attachment", { ...base, attachment: { type: "file", filename: "/w/khach/gia.ts", content: {} } });
    expect(verdict([typedPrompt("x", base), attached])).toBe("outside_file");
    expect(verdict([typedPrompt("x", base), metadata("attachment", { ...base, attachment: { type: "diagnostics", files: [{ uri: "file:///w/khach/gia.ts" }] } })])).toBe("outside_file");
  });

  it("thư mục dự án không mở được, file bị gạt ra: loại các session có thể nằm trong đó", () => {
    const start = (): ProjectAccess => {
      const a = new ProjectAccess([segments("/w/app")]);
      a.take(seen(typedPrompt("x", base)), { project: "-w-app", file: FILE });
      return a;
    };
    const other = start();
    other.unread("/r/projects/-w-khac", null, null);
    expect(other.refusalOf(ID)).toBeNull();
    expect(other.unreadFolders()).toBe(1);
    const same = start();
    same.unread("/r/projects/-w-app", null, null);
    expect(same.refusalOf(ID)).toBe("not_fully_read");
    const loose = start();
    loose.unread("/r/projects/-w-app/agent-cu.jsonl", "-w-app", null);
    expect(loose.refusalOf(ID)).toBe("not_fully_read");
  });

  it("dòng hỏng trong file agent không mang id: loại các session có dòng trong file đó, session khác thì không", () => {
    const a = new ProjectAccess([segments("/w/app")]);
    const two = "00000002-0000-4000-8000-000000000000";
    a.take(seen(typedPrompt("x", base)), { project: "-w-app", file: FILE });
    a.take(seen(typedPrompt("x", { ...base, sessionId: two })), { project: "-w-app", file: `/r/projects/-w-app/${two}.jsonl` });
    const file = { project: "-w-app", file: "/r/projects/-w-app/agent-cu.jsonl" };
    a.take(seen(typedPrompt("x", base)), file);
    a.take(null, file);
    expect([a.refusalOf(ID), a.refusalOf(two)]).toEqual(["not_fully_read", null]);
  });

  it("quá nhiều đường dẫn để nhớ hết thì coi như không kiểm được", () => {
    const command = Array.from({ length: 5_100 }, (_, i) => `/tmp/f${i}`).join(" ");
    expect(verdict([toolUse("t", "Bash", { command }, base)])).toBe("not_fully_read");
  });

  it("session mở ở thư mục người dùng không làm mọi đường dẫn trong đó thành dự án khác", () => {
    const at = { ...base, cwd: "/home/ten/app" };
    const also = [[typedPrompt("x", { cwd: "/home/ten", sessionId: "s" }), "-home-ten"]] as const;
    expect(verdict([toolUse("t", "Bash", { command: "cat ~/.gitconfig /tmp/a" }, at)], { allowed: ["/home/ten/app"], project: "-home-ten-app", also })).toBeNull();
  });

  it("Windows không phân biệt hoa thường, Linux có", () => {
    expect(verdict([typedPrompt("x", { ...base, cwd: "/srv1/App" })], { allowed: ["/srv1/app"], project: "-srv1-app" })).toBe("other_project");
    const at = { ...base, cwd: "C:\\Users\\Ten\\App\\src" };
    expect(verdict([typedPrompt("x", at)], { allowed: ["c:/users/ten/app"], project: "C--Users-Ten-App" })).toBeNull();
  });

  it("thư mục khai mà không khớp dòng nào được báo", () => {
    const a = new ProjectAccess(["/w/app", "/w/go-sai"].map(segments));
    a.take(seen(typedPrompt("x", base)), { project: "-w-app", file: FILE });
    expect(a.unmatched()).toEqual([1]);
  });

  it("tên phải che lấy từ thư mục: tài khoản, thư mục khách, dự án; không lấy tên chung và thư mục con", () => {
    const f = new FolderNames();
    f.take("/home/khiem/work/khach-a/web-ban-hang/src/orders", "-home-khiem-work-khach-a-web-ban-hang");
    f.take("C:\\Users\\Khiem\\app", "C--Users-Khiem-app");
    expect(f.all()).toEqual(["Khiem", "khach-a", "khiem", "web-ban-hang"]);
  });

  it("lệnh nằm trong nháy của bash -c, eval, watch cũng được xét; chữ trong nháy của lệnh khác, và lệnh ở container thì không", () => {
    const run = (command: string) => verdict([toolUse("t", "Bash", { command }, { ...base, cwd: "/home/ten/work/app" })], { allowed: ["/home/ten/work/app"], project: "-home-ten-work-app" });
    for (const c of ['bash -c "cat ../khach/a.ts"', 'bash -lc "cd ../khach && cat a.ts"', "sh -c '../khach/run.sh'", 'eval "cat ../khach/a.ts"', 'watch -n 2 "ls ../khach"', 'pnpm exec sh -c "cat ../khach/a"', 'bash -euo pipefail -c "cat ../khach/a"', 'pwsh -Command "cat ../khach/a"', 'bash -c "cat \\"/home/ten/work/khach/a b.ts\\""']) expect(run(c), c).toBe("outside_file");
    for (const c of ['bash -c "pnpm test && pnpm lint"', 'bash -c "cd packages/a && ls"', 'git commit -m "sửa ../khach/a.ts cho đúng"', 'timeout 60 docker exec web sh -c "cat ../x"', 'docker exec web sh -c "cd /srv/app && cat ../x"', 'echo "bash -c" && ls']) expect(run(c), c).toBeNull();
  });

  it("dòng không chọn thắng thư mục cha đã chọn; dòng cụ thể hơn thắng; ngang nhau thì không cho (203 AC-2)", () => {
    const at = (cwd: string, allowed: readonly string[], denied: readonly string[]) => new ProjectAccess(allowed.map(segments), denied.map(segments)).allowsFolder(cwd);
    expect(at("/viec/khach/x", ["/viec"], ["/viec/khach"])).toBe(false);
    expect(at("/viec/app", ["/viec"], ["/viec/khach"])).toBe(true);
    expect(at("/viec/khach/x", ["/viec", "/viec/khach/x"], ["/viec/khach"])).toBe(true);
    expect(at("/viec/app", ["/viec/app"], ["/viec/app"])).toBe(false);
    // Cùng một thư mục nhìn từ WSL và từ Windows.
    expect(at("/mnt/c/Viec/Khach/x", ["/mnt/c/Viec"], ["C:/viec/khach"])).toBe(false);
    expect(at("/mnt/c/Viec/App", ["/mnt/c/Viec"], ["C:/viec/khach"])).toBe(true);
  });

  it("đứng ở thư mục cha mà lệnh gọi tên thư mục không được chọn thì loại, dù không có ./ (203 AC-2)", () => {
    const run = (command: string) => {
      const a = new ProjectAccess([segments("/viec")], [segments("/viec/khach")]);
      a.take(seen(toolUse("t", "Bash", { command }, { sessionId: ID, cwd: "/viec" })), { project: "-viec", file: FILE });
      return a.refusalOf(ID);
    };
    for (const c of ["cat khach/a.ts", "cd khach && ls", 'grep x "khach/b.ts"', "ls khach"]) expect(run(c), c).toBe("outside_file");
    for (const c of ["cat app/a.ts", "cat khach-moi/a.ts", "pnpm test"]) expect(run(c), c).toBeNull();
  });

  it("chọn cả thư mục cha lẫn thư mục con thì cả hai đều tính là có khớp", () => {
    const a = new ProjectAccess([segments("/w/app"), segments("/w/app/packages/x"), segments("/w/sai")]);
    a.take(seen(typedPrompt("x", { ...base, cwd: "/w/app/packages/x" })), { project: "-w-app-packages-x", file: FILE });
    expect(a.unmatched()).toEqual([2]);
  });
});
