import { beforeEach, describe, expect, it } from "vitest";
import { openAppStorage } from "../../../shared/infrastructure/sqlite/app-storage.ts";
import { SqliteUnitOfWork } from "../../../shared/infrastructure/sqlite/sqlite-unit-of-work.ts";
import { ControllableClock } from "../../../shared/testing/controllable-clock.ts";
import { SqliteGitHubLoginCheckRepository } from "../infrastructure/sqlite-github-login-check-repository.ts";
import { SqliteUserAccountRepository } from "../infrastructure/sqlite-user-account-repository.ts";
import { ChangeUsername } from "./change-username.ts";
import { GetGitHubLogin, GitHubLoginLookups, SetGitHubLogin } from "./github-login.ts";
import type { GitHubUserDirectory, GitHubUserLookup } from "./github-user-directory.port.ts";

const T = "2026-12-01T03:00:00.000Z";
const MIN = 60_000;
const at = (ms: number) => new Date(new Date(T).getTime() + ms).toISOString();

/** Directory giả: biết một tập login (không phân biệt hoa thường); có thể giữ lời đáp (treo) hoặc trả lỗi theo login. */
class ScriptedDirectory implements GitHubUserDirectory {
  readonly calls: string[] = [];
  known: string[] = [];
  unavailable = new Map<string, string>();
  hang = new Set<string>();
  private readonly held: Array<() => void> = [];

  async find(login: string): Promise<GitHubUserLookup> {
    this.calls.push(login);
    if (this.hang.has(login)) await new Promise<void>((resolve) => this.held.push(resolve));
    const reason = this.unavailable.get(login);
    if (reason !== undefined) return { kind: "unavailable", reason };
    const found = this.known.find((k) => k.toLowerCase() === login.toLowerCase());
    return found === undefined ? { kind: "not_found" } : { kind: "found", login: found };
  }

  release(): void {
    for (const r of this.held.splice(0)) r();
  }
}

function build() {
  const db = openAppStorage({ path: ":memory:" });
  const clock = new ControllableClock();
  clock.set(T);
  const accounts = new SqliteUserAccountRepository(db);
  const checks = new SqliteGitHubLoginCheckRepository(db);
  const unitOfWork = new SqliteUnitOfWork(db);
  const directory = new ScriptedDirectory();
  const lines: string[] = [];
  const deps = { accounts, checks, directory, unitOfWork, clock, log: (l: string) => lines.push(l), lookupWaitMs: 30 };
  const lookups = new GitHubLoginLookups(deps);
  const add = (username: string, role: "admin" | "member" = "member") =>
    accounts.add({ username, usernameKey: username.toLowerCase(), role, passwordHash: "h", createdAt: T }).id;
  return {
    db, clock, accounts, checks, directory, lines, add,
    get: new GetGitHubLogin(lookups),
    set: new SetGitHubLogin(deps, lookups),
    changeUsername: new ChangeUsername({ accounts, unitOfWork }),
  };
}

describe("104 AC-3 GetGitHubLogin: tra lười, cache, gộp, lỗi", () => {
  let s: ReturnType<typeof build>;
  beforeEach(() => {
    s = build();
  });

  it("hai lần đọc → một lần tra; matched kèm login GitHub trả về", async () => {
    const u1 = s.add("dong-nghiep");
    s.directory.known = ["Dong-Nghiep"];
    const first = await s.get.get(u1);
    const second = await s.get.get(u1);
    expect(s.directory.calls).toEqual(["dong-nghiep"]);
    expect(first).toEqual({ login: "dong-nghiep", source: "username", status: { state: "matched", githubLogin: "Dong-Nghiep", checkedAt: T } });
    expect(second).toEqual(first);
    expect(await s.get.identityOf(u1)).toEqual({ state: "matched", login: "Dong-Nghiep" });
  });

  it("hai lần đọc đồng thời của tài khoản chưa tra → một lần tra", async () => {
    const u2 = s.add("u-hai");
    s.directory.hang.add("u-hai");
    const both = Promise.all([s.get.get(u2), s.get.identityOf(u2)]);
    await new Promise((r) => setTimeout(r, 5));
    s.directory.release();
    const [view, identity] = await both;
    expect(s.directory.calls).toEqual(["u-hai"]);
    expect(view?.status.state).toBe("not_found");
    expect(identity).toEqual({ state: "unmatched" });
  });

  it("không trả lời trong giới hạn → unchecked timeout; trong 10 phút không tra lại, từ 10 phút tra lại", async () => {
    const u3 = s.add("u-ba");
    s.directory.hang.add("u-ba");
    expect(await s.get.get(u3)).toEqual({ login: "u-ba", source: "username", status: { state: "unchecked", reason: "timeout", checkedAt: T } });
    s.directory.hang.clear();
    s.directory.release();
    s.clock.set(at(5 * MIN));
    expect((await s.get.get(u3))?.status.state).toBe("unchecked");
    expect(s.directory.calls).toEqual(["u-ba"]);
    s.clock.set(at(10 * MIN));
    expect((await s.get.get(u3))?.status.state).toBe("not_found");
    expect(s.directory.calls).toEqual(["u-ba", "u-ba"]);
  });

  it("unavailable(not_authenticated) → unchecked kèm reason; identity unmatched", async () => {
    const u4 = s.add("u-bon");
    s.directory.unavailable.set("u-bon", "not_authenticated");
    expect((await s.get.get(u4))?.status).toEqual({ state: "unchecked", reason: "not_authenticated", checkedAt: T });
    expect(await s.get.identityOf(u4)).toEqual({ state: "unmatched" });
  });

  it("đổi username khi đang dùng username → tra lại login mới; log không có login, CHECK chỉ khi kết quả đổi", async () => {
    const admin = s.add("quan-tri", "admin");
    const u1 = s.add("dong-nghiep");
    s.directory.known = ["Dong-Nghiep"];
    await s.get.get(u1);
    s.clock.set(at(25 * 60 * MIN));
    await s.get.get(u1); // tra lại cùng kết quả: không log
    expect(s.changeUsername.change(admin, u1, "dn-2")).toEqual({ ok: true, changed: true });
    await s.get.get(u1);
    expect(s.directory.calls).toEqual(["dong-nghiep", "dong-nghiep", "dn-2"]);
    expect(s.lines).toEqual([`[auth] GITHUB_LOGIN_CHECK user=${u1} result=matched`, `[auth] GITHUB_LOGIN_CHECK user=${u1} result=not_found`]);
    for (const l of s.lines) expect(l).not.toMatch(/dong-nghiep|dn-2/i);
  });

  it("lần tra cho khoá cũ về sau khi login đã đổi không thành trạng thái của login mới", async () => {
    const u1 = s.add("dong-nghiep");
    s.directory.known = ["dong-nghiep", "dn-github"];
    s.directory.hang.add("dong-nghiep");
    const stale = s.get.get(u1);
    await new Promise((r) => setTimeout(r, 2));
    s.directory.hang.clear();
    const saved = await s.set.set(u1, "dn-github");
    expect(saved).toMatchObject({ ok: true, view: { login: "dn-github", status: { state: "matched", githubLogin: "dn-github" } } });
    s.directory.release();
    await stale;
    expect(s.checks.find(u1)).toMatchObject({ loginKey: "dn-github", result: "matched" });
    expect((await s.get.get(u1))?.status).toEqual({ state: "matched", githubLogin: "dn-github", checkedAt: T });
  });
});

describe("104 AC-4 SetGitHubLogin", () => {
  let s: ReturnType<typeof build>;
  let u1: number;
  beforeEach(async () => {
    s = build();
    u1 = s.add("dong-nghiep");
    s.directory.known = ["dong-nghiep", "dn-github"];
    await s.get.get(u1);
    s.directory.calls.length = 0;
    s.lines.length = 0;
  });

  it("lưu login tự đặt và luôn tra lại dù kết quả cũ còn mới", async () => {
    s.clock.set(at(MIN));
    const r = await s.set.set(u1, " @dn-github ");
    expect(r).toEqual({ ok: true, view: { login: "dn-github", source: "custom", status: { state: "matched", githubLogin: "dn-github", checkedAt: at(MIN) } } });
    expect(s.accounts.findById(u1)?.githubLogin).toBe("dn-github");
    expect(s.directory.calls).toEqual(["dn-github"]);
    expect(s.lines).toContain(`[auth] GITHUB_LOGIN_SET user=${u1} source=custom`);
  });

  it("sai cú pháp → invalid_github_login, không đổi gì, không tra", async () => {
    await s.set.set(u1, "dn-github");
    const before = s.checks.find(u1);
    s.directory.calls.length = 0;
    expect(await s.set.set(u1, "a b")).toEqual({ ok: false, error: "invalid_github_login" });
    expect(s.accounts.findById(u1)?.githubLogin).toBe("dn-github");
    expect(s.checks.find(u1)).toEqual(before);
    expect(s.directory.calls).toEqual([]);
  });

  it("null hoặc trùng username → dùng username, tra lại", async () => {
    await s.set.set(u1, "dn-github");
    for (const input of [null, "DONG-NGHIEP"]) {
      s.directory.calls.length = 0;
      const r = await s.set.set(u1, input);
      expect(r).toMatchObject({ ok: true, view: { login: "dong-nghiep", source: "username" } });
      expect(s.accounts.findById(u1)?.githubLogin).toBeNull();
      expect(s.directory.calls).toEqual(["dong-nghiep"]);
    }
  });

  it("gửi lại giá trị đang lưu (Kiểm tra lại) → tra lại, checkedAt mới; log không chứa login", async () => {
    await s.set.set(u1, "dn-github");
    s.clock.set(at(2 * MIN));
    s.directory.calls.length = 0;
    const r = await s.set.set(u1, "dn-github");
    expect(s.directory.calls).toEqual(["dn-github"]);
    expect(r).toMatchObject({ ok: true, view: { status: { checkedAt: at(2 * MIN) } } });
    expect(s.lines.filter((l) => l.includes("GITHUB_LOGIN_SET"))).toEqual([`[auth] GITHUB_LOGIN_SET user=${u1} source=custom`, `[auth] GITHUB_LOGIN_SET user=${u1} source=custom`]);
    for (const l of s.lines) expect(l).not.toMatch(/dn-github|dong-nghiep/i);
  });

  it("tài khoản không có → account_not_found", async () => {
    expect(await s.set.set(999, "x")).toEqual({ ok: false, error: "account_not_found" });
    expect(await s.get.get(999)).toBeNull();
  });
});
