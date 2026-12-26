import { describe, expect, it } from "vitest";
import { summarizeCommand } from "./shell-command.ts";

const bash = (c: string) => summarizeCommand(c, "bash");
const label = (c: string): string => bash(c).label;

describe("summarizeCommand (201 AC-4, AC-2)", () => {
  it.each([
    ["pnpm install --frozen-lockfile", "pnpm install"],
    ["cd apps/app && pnpm install", "pnpm install"],
    ["FOO=bar BAZ=1 pnpm -s run test:unit 2>&1 | tail -20", "pnpm test"],
    ["pnpm --filter ./apps/app exec tsc --noEmit", "tsc"],
    ["pnpm -w test", "pnpm test"],
    ["npx -y vitest run a.test.ts", "vitest"],
    ["timeout 60 python3 x.py", "python3"],
    ["sudo apt-get install jq", "apt-get"],
    ["git -c a=b commit -m 'fix build test'", "git"],
    ["git commit -m \"fix; build && test\"", "git commit"],
    ["/usr/bin/env node x.js", "node"],
    ["./gradlew.bat build", "gradlew"],
    ["(cd x && git status)", "git status"],
    ["cd /khong/co", "cd"],
    ["git status; git status", "git status"],
    ["cat <<'EOF' > a.txt\nnpm test\nEOF\n", "cat"],
    ["echo $(npm test)", "other"],
    ["# ghi chú npm test\nls -la", "ls"],
    ["", "other"],
  ])("%s → %s", (command, expected) => expect(label(command)).toBe(expected));

  it("nhiều lệnh khác nhau nối nhau là multi", () => {
    expect(label("git add . && docker build .")).toBe("multi");
  });

  it("chương trình, script, lệnh con lạ không bao giờ in ra", () => {
    for (const c of ["BIMAT --x", "./BIMAT.sh", "pnpm run BIMAT", "pnpm BIMAT", "git BIMAT", "npx BIMAT", "docker run BIMAT", "\"C:\\Program Files\\BIMAT\\a.exe\" x", "BIMAT=1", "$BIMAT"]) expect(label(c)).not.toMatch(/BIMAT/i);
    expect(label("./BIMAT.sh")).toBe("other");
  });

  it("PowerShell: gán biến là chuẩn bị, dấu \\ không phải ký tự thoát", () => {
    expect(summarizeCommand("$env:X = \"1\"; pnpm build", "powershell")).toEqual({ label: "pnpm build", role: "check" });
    expect(summarizeCommand("Get-Content C:\\a\\b.txt | Select-Object -First 1", "powershell")).toEqual({ label: "get-content", role: "probe" });
  });

  it("vai của lệnh", () => {
    expect([bash("pnpm typecheck"), bash("cd a && cargo test"), bash("git add . && pnpm lint")].map((s) => s.role)).toEqual(["check", "check", "check"]);
    expect([bash("grep -r x ."), bash("git diff --quiet"), bash("which node")].map((s) => s.role)).toEqual(["search", "search", "search"]);
    expect([bash("ls x"), bash("cat a b")].map((s) => s.role)).toEqual(["probe", "probe"]);
    expect([bash("git commit -m 'run test build'"), bash("pnpm install"), bash("cat <<EOF\npnpm test\nEOF")].map((s) => s.role)).toEqual(["normal", "normal", "probe"]);
  });
});
