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
    expect(names.all().get((labels[1] ?? "").replace("make test", ""))).toBe("test-acme");
    expect(of("make deploy-acme").label).toBe(labels[0]);
    expect(of("make test-acme").check).toBe(true);
  });

  it.each([
    ["docker compose run --rm -e A=1 app pytest -q", "pytest", true],
    ["yarn workspace web test", "yarn test", true],
    ["make lint test", "make lint test", true],
    ["make -n verify", "make verify", false],
    ["tsc --version", "tsc", false],
    ["npx playwright install chromium", "playwright", false],
    ["mvn -s settings.xml -P prod package", "mvn package", false],
    ["pnpm lint & pnpm test & wait", "pnpm lint + pnpm test", true],
    ["until grep -q xong /tmp/v.log; do sleep 5; done", "sleep", false],
    ["sleep 300; tail -5 /tmp/v.log", "sleep", false],
  ])("%s → %s, kiểm = %s", (raw, label, check) => expect(of(raw)).toMatchObject({ label, check }));

  it("chữ không giống tên thì không giữ, không băm", () => {
    const names = new PrivateNames();
    for (const c of ["npm run https://bob:hunter2@npm.acme.test/x", "npm run 123456", "./gradlew -PapiKey abc123 publish", "make a1b2c3d4e5f6a7b8c9", "npm run gh" + "p_R4nd0mFakeValue1234567890abcdefGH"]) of(c, names);
    expect([...names.all().values()].filter((n) => /hunter|\d{3}/.test(n))).toEqual([]);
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
    ["pnpm vitest --run", false],
    ["pnpm test -- --run", false],
    ["vitest run --config vitest.ci.ts", false],
    ["pytest tests/", false],
    ["go test -run TestX ./...", true],
    ["cargo test -p x", true],
    ["./gradlew test --tests com.x.Foo", true],
    ["./mvnw test -Dtest=Foo", true],
    ["turbo run test --filter=web", true],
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
    for (const c of ["gh pr create --fill", "git push && gh pr create -t 'a' -b \"$(cat <<'EOF'\nx\nEOF\n)\"", "glab mr create"]) expect([c, of(c).createsPullRequest?.how]).toEqual([c, "sure"]);
    for (const c of ["gh pr create --fill 2>&1 | tail -3", "gh pr create; echo xong"]) expect([c, of(c).createsPullRequest?.how]).toEqual([c, "hidden"]);
    for (const c of ["gh pr view 3", "gh pr view || gh pr create --fill", "gh pr create -R a/khac", "gh pr create --web", "gh pr create --help", "gh pr create --dry-run", "echo 'gh pr create'", "gh issue create"]) expect([c, of(c).createsPullRequest]).toEqual([c, null]);
  });

  it("thư mục và nhánh của PR; `cd` cộng dồn, đọc được cả trong nháy", () => {
    const pr = (c: string): unknown => of(c).createsPullRequest;
    expect(pr('cd "/w/docs" && gh pr create --head feat/z')).toEqual({ how: "sure", directory: "/w/docs", head: "feat/z" });
    expect(pr("cd a && cd 'b c' && gh pr create --head=me:feat/z")).toEqual({ how: "sure", directory: "a/b c", head: "me:feat/z" });
    expect(pr("cd a && popd && gh pr create")).toMatchObject({ directory: "$popd" });
    expect(pr("pnpm test && cd ../docs && gh pr create")).toMatchObject({ directory: "../docs" });
  });

  it("từng lệnh kiểm trong chuỗi có chỗ chạy và phần được chọn riêng", () => {
    expect(of("mkdir -p dist && pnpm --filter web test a.test.ts && npx eslint src/a.ts").checks).toEqual([
      { base: "pnpm test", directory: null, scope: "--filter web", select: "a.test.ts" },
      { base: "eslint", directory: null, scope: "", select: "src/a.ts" },
    ]);
    expect(of("pnpm lint && pnpm test 'a b.test.ts'")).toMatchObject({ label: "pnpm lint + pnpm test [một phần]", partial: false });
    for (const c of ["npx eslint .", "npx tsc --noEmit", "cargo clippy", "go vet ./...", "pnpm vitest run", "ruff check .", "make verify"]) expect([c, of(c).checks[0]?.select]).toEqual([c, ""]);
    expect(of("git push").checks).toEqual([]);
  });

  it("chờ CI, xem PR và tạo PR là các nhãn khác nhau", () => {
    expect(["gh pr checks 5 --watch", "gh run watch 1", "gh pr create -f", "gh -R a/b pr view", "gh api x", "gh pr bí-mật"].map((c) => of(c).label)).toEqual(["gh pr checks", "gh run watch", "gh pr create", "gh pr view", "gh api", "gh pr"]);
  });

  it("lệnh kiểm có sửa file, và ghi file bằng chuyển hướng, đều là có thể đã sửa", () => {
    for (const c of ["npx prettier --write .", "pnpm lint --fix", "pnpm run lint:fix", "make generate", "make fmt", "cargo fmt", "echo x > a.ts", "cat a | tee b.ts", "find . -name x -delete"]) expect([c, of(c).mayEdit]).toEqual([c, true]);
    for (const c of ["pnpm test > /tmp/t.log 2>&1", "make verify", "pnpm lint"]) expect([c, of(c).mayEdit]).toEqual([c, false]);
  });

  it("server và lệnh theo dõi không bao giờ xong", () => {
    for (const c of ["pnpm dev", "docker compose up", "docker compose logs -f", "make start", "pnpm run dev:web"]) expect([c, of(c).service]).toEqual([c, true]);
    for (const c of ["pnpm test", "make verify", "docker build .", "docker compose up -d"]) expect([c, of(c).service]).toEqual([c, false]);
  });

  it("chạy tách bằng &, và lệnh có thể đổi file", () => {
    for (const c of ["pnpm dev &", "nohup make verify > /tmp/v.log 2>&1 & echo $!"]) expect([c, of(c).detached, of(c).exitShown]).toEqual([c, true, false]);
    expect(of("pnpm lint & pnpm test & wait")).toMatchObject({ detached: false, exitShown: false });
    expect(of("pnpm lint && pnpm test").detached).toBe(false);
    for (const c of ["sed -i s/a/b/ x.ts", "cat <<'EOF' > x.ts\na\nEOF"]) expect([c, of(c).mayEdit]).toEqual([c, true]);
    for (const c of ["sed -n 1,5p x.ts", "cat x 2>/dev/null", "ls > /dev/null"]) expect([c, of(c).mayEdit]).toEqual([c, false]);
    expect(of("git checkout a.ts").mayEdit).toBe(true);
    expect(of("grep x y").mayEdit).toBe(false);
    expect(of("pnpm test").mayEdit).toBe(false);
  });
});
