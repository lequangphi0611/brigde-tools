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
    ["uv run pytest -q", "pytest"],
    ["python3 -m pytest", "pytest"],
    ["pnpm type-check", "pnpm type-check"],
    ["turbo run test --filter x", "turbo test"],
    ["docker compose exec BIMAT pnpm test", "pnpm test"],
    ["docker compose exec BIMAT ./BIMAT.sh", "docker compose"],
    ["cat a.sql | docker exec -i db psql", "psql"],
    ["ps aux | grep node | head", "grep"],
    ["pnpm install | tee log.txt", "pnpm install"],
  ])("%s → %s", (command, expected) => expect(label(command)).toBe(expected));

  it("nhiều lệnh khác nhau nối nhau là multi", () => {
    expect(label("git add . && docker build .")).toBe("multi");
  });

  it("chương trình, script, lệnh con lạ không bao giờ in ra", () => {
    for (const c of ["BIMAT --x", "./BIMAT.sh", "pnpm run BIMAT", "pnpm BIMAT", "git BIMAT", "npx BIMAT", "docker run BIMAT", "\"C:\\Program Files\\BIMAT\\a.exe\" x", "BIMAT=1", "$BIMAT"]) expect(label(c)).not.toMatch(/BIMAT/i);
    expect(label("./BIMAT.sh")).toBe("other");
  });

  it("PowerShell: gán biến là chuẩn bị, dấu \\ không phải ký tự thoát", () => {
    expect(summarizeCommand("$env:X = \"1\"; pnpm build", "powershell")).toEqual({ label: "pnpm build", role: "check", searches: false, builds: true });
    expect(summarizeCommand("Get-Content C:\\a\\b.txt | Select-Object -First 1", "powershell")).toEqual({ label: "get-content", role: "probe", searches: false, builds: false });
  });

  it("PowerShell: khối { } là lệnh riêng, điều kiện của if thì bỏ, here-string không phải lệnh", () => {
    const ps = (c: string) => summarizeCommand(c, "powershell");
    expect(ps("pnpm install; if ($?) { pnpm build }")).toMatchObject({ label: "multi", role: "check" });
    expect(ps("cd app; if ($LASTEXITCODE -eq 0) { pnpm test }")).toMatchObject({ label: "pnpm test", role: "check" });
    expect(ps("if (Test-Path dist) { Remove-Item -Recurse dist }")).toMatchObject({ label: "remove-item", role: "normal", searches: false });
    expect(ps("Get-ChildItem x -Recurse | Where-Object { $_.Length -gt 5 } | Select-Object Name")).toMatchObject({ label: "get-childitem", role: "probe" });
    expect(ps("Get-Process | Where-Object { $_.Name -eq 'a' }").label).toBe("get-process");
    expect(ps("Invoke-RestMethod -Headers @{A='x'} -Uri y").label).toBe("invoke-restmethod");
    expect(ps("git show HEAD@{1}").label).toBe("git show");
    for (const c of ["1..3 | ForEach-Object { pnpm test }", "& { pnpm test }", "Measure-Command { pnpm test }", "Get-ChildItem | ForEach-Object { pnpm --dir $_ test } | Out-Null", "gci | Where-Object { $_ -match '\\{' }; pnpm test"]) expect([c, ps(c).role]).toEqual([c, "check"]);
    for (const c of ["gci | ? { $_.Length } | % { $_.Name }", "gci | where { $_.Length }"]) expect(ps(c)).toMatchObject({ label: "gci", role: "probe" });
    for (const c of ['git push 2>&1 | ForEach-Object { "$_" }', "git push 2>&1 | % { [string]$_ }"]) expect(ps(c).label).toBe("git push");
    expect(ps("where node").role).toBe("search");
    expect(summarizeCommand("uv run ".repeat(2_800), "bash").label).toBe("uv run");
    expect(ps("try { pnpm test } catch { exit 1 }")).toMatchObject({ label: "pnpm test", role: "check" });
    expect(ps("git commit -m @'\nfix: don't crash\nmake test work\n'@")).toMatchObject({ label: "git commit", role: "normal" });
  });

  it("chạy test qua chương trình khác vẫn là check", () => {
    for (const c of ["uv run pytest", "python -m mypy .", "python -m unittest", "poetry run pytest", "node --test", "npx tsx --test a.ts", "turbo run build", "deno test", "pnpm type-check", "pnpm run check-types", "docker compose exec app pnpm test", "set -o pipefail; pnpm test | grep x", "uv run python -m pytest", "uv run --with x pytest", "docker compose exec app python -m pytest", "docker compose exec app pnpm --filter web test", "docker compose -f a.yml exec -T app pytest", "docker exec -w /app web pnpm test", "turbo run --filter web test"]) expect([c, bash(c).role]).toEqual([c, "check"]);
  });

  it("vai của lệnh", () => {
    expect([bash("pnpm typecheck"), bash("cd a && cargo test"), bash("git add . && pnpm lint")].map((s) => s.role)).toEqual(["check", "check", "check"]);
    expect([bash("grep -r x ."), bash("git diff --quiet"), bash("which node")].map((s) => s.role)).toEqual(["search", "search", "search"]);
    expect([bash("ls x"), bash("cat a b")].map((s) => s.role)).toEqual(["probe", "probe"]);
    expect([bash("git commit -m 'run test build'"), bash("pnpm install"), bash("cat <<EOF\npnpm test\nEOF")].map((s) => s.role)).toEqual(["normal", "normal", "probe"]);
  });
});
