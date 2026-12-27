import { describe, expect, it } from "vitest";
import { PrivateNames, workCommandOf } from "./work-command.ts";

const of = (raw: string, names = new PrivateNames()) => workCommandOf(raw, "bash", names);

describe("workCommandOf (211 AC-3)", () => {
  it.each([
    ["make verify", "make verify", true],
    ["cd app && make -C sub -j 4 verify 2>&1 | tail -5", "make verify", true],
    ["make clean", "make clean", false],
    ["make", "make", false],
    ["make CI=1 lint", "make lint", true],
    ["./gradlew :app:test --info", "gradlew test", true],
    ["./gradlew clean ktlintCheck", "gradlew ktlintCheck", true],
    ["pnpm typecheck", "pnpm typecheck", true],
    ["pnpm install", "pnpm install", false],
    ["pnpm lint && pnpm test", "pnpm lint + pnpm test", true],
    ["git add . && pnpm lint && git commit -m 'x'", "pnpm lint", true],
    ["ls && cat x && git commit -m x", "git commit", false],
    ["cat a | grep b", "grep", false],
    ["sleep 60", "sleep", false],
    ["docker compose exec app make verify", "make verify", true],
    ["git fetch; git add a; git commit; git push; git tag", "git fetch + git add + git commit + …", false],
  ])("%s → %s", (raw, label, check) => expect(of(raw)).toMatchObject({ label, check }));

  it("tên riêng thành mã, ổn định, khác nhau thì mã khác nhau; chữ thật chỉ ở PrivateNames", () => {
    const names = new PrivateNames();
    const labels = ["make deploy-acme", "make test-acme", "pnpm run acme", "pnpm test:acme", "./scripts/acme.sh --x", "node tools/acme.mjs", "bash acme.sh", "./gradlew acmeTest"].map((c) => of(c, names).label);
    for (const l of labels) expect(l).not.toMatch(/acme/i);
    expect(labels[0]).toMatch(/^make#[0-9a-f]{8}$/);
    expect(labels[1]).toMatch(/^make test#[0-9a-f]{8}$/);
    expect(labels[2]).toMatch(/^pnpm#[0-9a-f]{8}$/);
    expect(labels[3]).toMatch(/^pnpm test#[0-9a-f]{8}$/);
    expect(labels[4]).toMatch(/^script#[0-9a-f]{8}$/);
    expect(labels[4]).toBe(labels[6]);
    expect(names.all().get(labels[1] ?? "")).toBe("test-acme");
    expect(of("make deploy-acme").label).toBe(labels[0]);
    expect(of("make test-acme").check).toBe(true);
  });

  it("chương trình lạ không có đuôi file là other: có thể là bí mật chạy nhầm", () => {
    const names = new PrivateNames();
    expect(of("BIMAT123 --x", names).label).toBe("other");
    expect(names.all().size).toBe(0);
  });

  it.each([
    ["pnpm test src/a.test.ts", true],
    ["pnpm vitest run src/a.test.ts", true],
    ["npx vitest run -t 'tên test'", true],
    ["pytest -k login", true],
    ["pnpm test \"src/a b.test.ts\"", true],
    ["pnpm test", false],
    ["pnpm vitest run", false],
    ["pnpm test --reporter dot", false],
    ["pnpm test 2>&1 | tail -20", false],
    ["pnpm test > out.txt", false],
    ["go test ./...", false],
    ["pnpm lint src", false],
  ])("%s: chạy một phần = %s", (raw, partial) => {
    expect(of(raw).partial).toBe(partial);
    expect(of(raw).label.endsWith("[một phần]")).toBe(partial);
  });

  it.each([
    ["pnpm test", true],
    ["cd a && pnpm test && git add .", true],
    ["set -o pipefail; pnpm test | tail", true],
    ["set -e\npnpm test\necho xong", true],
    ["pnpm test 2>&1 | tail -20", false],
    ["pnpm test; echo $?", false],
    ["pnpm test || true", false],
    ["pnpm lint; pnpm test", false],
  ])("%s: mã thoát nói lên kết quả = %s", (raw, shown) => expect(of(raw).exitShown).toBe(shown));

  it("nhận lệnh tạo PR; xem, liệt kê, thử thì không", () => {
    for (const c of ["gh pr create --fill", "git push && gh pr create -t 'a' -b \"$(cat <<'EOF'\nx\nEOF\n)\"", "gh -R a/b pr create", "glab mr create"]) expect([c, of(c).createsPullRequest]).toEqual([c, true]);
    for (const c of ["gh pr view 3", "gh pr create --help", "gh pr create --dry-run", "echo 'gh pr create'", "gh issue create"]) expect([c, of(c).createsPullRequest]).toEqual([c, false]);
  });

  it("chạy tách bằng &, và lệnh có thể đổi file", () => {
    expect(of("pnpm dev &").detached).toBe(true);
    expect(of("pnpm lint && pnpm test").detached).toBe(false);
    for (const c of ["sed -i s/a/b/ x.ts", "cat <<'EOF' > x.ts\na\nEOF"]) expect([c, of(c).mayEdit]).toEqual([c, true]);
    for (const c of ["sed -n 1,5p x.ts", "cat x 2>/dev/null", "ls > /dev/null"]) expect([c, of(c).mayEdit]).toEqual([c, false]);
    expect(of("git checkout a.ts").mayEdit).toBe(true);
    expect(of("grep x y").mayEdit).toBe(false);
    expect(of("pnpm test").mayEdit).toBe(false);
  });
});
