import type { GitHubIdentity } from "../../../shared/github-identity.ts";
import type { Clock } from "../../../shared/ports/clock.port.ts";
import type { UnitOfWork } from "../../../shared/ports/unit-of-work.port.ts";
import {
  checkDue,
  effectiveGitHubLogin,
  gitHubLoginKeyOf,
  githubLoginStatus,
  parseGitHubLoginInput,
  type GitHubLoginCheck,
  type GitHubLoginCheckResult,
} from "../domain/github-login.ts";
import type { UserAccount, UserId } from "../domain/session.ts";
import type { GitHubLoginCheckRepository } from "./github-login-check-repository.port.ts";
import { githubLoginLine } from "./github-login-line.ts";
import type { GitHubUserDirectory, GitHubUserLookup } from "./github-user-directory.port.ts";
import type { UserAccountRepository } from "./user-account-repository.port.ts";

/** Trạng thái hiển thị (D-5). `unchecked` với `reason`/`checkedAt` null = chưa có lần tra nào cho login hiện tại. */
export type GitHubLoginStatusView =
  | { readonly state: "matched"; readonly githubLogin: string; readonly checkedAt: string }
  | { readonly state: "not_found"; readonly checkedAt: string }
  | { readonly state: "unchecked"; readonly reason: string | null; readonly checkedAt: string | null };

/** `GET|PUT /api/account/github-login` (D-5): login hiệu lực, nguồn, trạng thái. */
export interface GitHubLoginView {
  readonly login: string;
  readonly source: "username" | "custom";
  readonly status: GitHubLoginStatusView;
}

/** Thời gian chờ tối đa một lần tra (D-2). */
export const GITHUB_LOGIN_LOOKUP_WAIT_MS = 5_000;

export interface GitHubLoginDeps {
  readonly accounts: UserAccountRepository;
  readonly checks: GitHubLoginCheckRepository;
  readonly directory: GitHubUserDirectory;
  readonly unitOfWork: UnitOfWork;
  readonly clock: Clock;
  /** In một dòng `[auth]` (đã dựng bằng `githubLoginLine`). */
  readonly log: (line: string) => void;
  /** Mặc định `GITHUB_LOGIN_LOOKUP_WAIT_MS`; test đặt nhỏ. */
  readonly lookupWaitMs?: number;
}

interface Snapshot {
  readonly account: UserAccount;
  readonly check: GitHubLoginCheck | null;
}

function viewOf({ account, check }: Snapshot): GitHubLoginView {
  const login = effectiveGitHubLogin(account);
  const source = account.githubLogin === null ? "username" : "custom";
  const state = githubLoginStatus(account, check);
  // `state` khác `unchecked` chỉ khi `check` còn hiệu lực (khoá trùng).
  if (state === "matched" && check) return { login, source, status: { state, githubLogin: check.githubLogin ?? login, checkedAt: check.checkedAt } };
  if (state === "not_found" && check) return { login, source, status: { state, checkedAt: check.checkedAt } };
  const current = check !== null && check.loginKey === gitHubLoginKeyOf(login) ? check : null;
  return { login, source, status: { state: "unchecked", reason: current?.reason ?? null, checkedAt: current?.checkedAt ?? null } };
}

const resultOf = (lookup: GitHubUserLookup): { result: GitHubLoginCheckResult; githubLogin: string | null; reason: string | null } =>
  lookup.kind === "found"
    ? { result: "matched", githubLogin: lookup.login, reason: null }
    : lookup.kind === "not_found"
      ? { result: "not_found", githubLogin: null, reason: null }
      : { result: "unchecked", githubLogin: null, reason: lookup.reason };

/**
 * Tra GitHub login lười (D-2, ADR-0049 quyết định 4): đọc tài khoản + kết quả; cần tra thì gọi `GitHubUserDirectory` NGOÀI
 * transaction (chờ tối đa 5 giây), rồi ghi trong một `UnitOfWork` theo khoá đã tra. Các lần đọc đồng thời của cùng
 * (tài khoản, khoá) dùng chung một lần tra đang chạy (bộ nhớ). Một lần tra về muộn cho khoá cũ (login đã đổi) không được ghi.
 */
export class GitHubLoginLookups {
  private readonly inFlight = new Map<string, Promise<void>>();

  constructor(private readonly deps: GitHubLoginDeps) {}

  /** Tài khoản + kết quả hiện tại sau khi tra (nếu `force` hoặc `checkDue`); `null` khi không có tài khoản. */
  async current(userId: UserId, force = false): Promise<Snapshot | null> {
    const before = this.read(userId);
    if (before === null) return null;
    if (!force && !checkDue(before.account, before.check, this.deps.clock.now().toISOString())) return before;
    await this.lookup(userId, effectiveGitHubLogin(before.account));
    return this.read(userId);
  }

  private read(userId: UserId): Snapshot | null {
    const { accounts, checks, unitOfWork } = this.deps;
    return unitOfWork.run(() => {
      const account = accounts.findById(userId);
      return account === null ? null : { account, check: checks.find(userId) };
    });
  }

  private lookup(userId: UserId, login: string): Promise<void> {
    const loginKey = gitHubLoginKeyOf(login);
    const key = `${userId}:${loginKey}`;
    const running = this.inFlight.get(key);
    if (running) return running;
    const task = this.findWithin(login)
      .then((lookup) => this.record(userId, loginKey, lookup))
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, task);
    return task;
  }

  private async findWithin(login: string): Promise<GitHubUserLookup> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<GitHubUserLookup>((resolve) => {
      timer = setTimeout(() => resolve({ kind: "unavailable", reason: "timeout" }), this.deps.lookupWaitMs ?? GITHUB_LOGIN_LOOKUP_WAIT_MS);
    });
    try {
      return await Promise.race([
        this.deps.directory.find(login).catch((): GitHubUserLookup => ({ kind: "unavailable", reason: "process_failed" })),
        timeout,
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private record(userId: UserId, loginKey: string, lookup: GitHubUserLookup): void {
    const { accounts, checks, unitOfWork, clock, log } = this.deps;
    const changed = unitOfWork.run(() => {
      const account = accounts.findById(userId);
      // Login đã đổi trong lúc tra (hoặc tài khoản đã xoá): kết quả này không thuộc login hiện tại, không ghi.
      if (account === null || gitHubLoginKeyOf(effectiveGitHubLogin(account)) !== loginKey) return null;
      const previous = checks.find(userId);
      const next: GitHubLoginCheck = { userId, loginKey, ...resultOf(lookup), checkedAt: clock.now().toISOString() };
      checks.save(next);
      const same = previous !== null && previous.loginKey === next.loginKey && previous.result === next.result && previous.reason === next.reason;
      return same ? null : next;
    });
    if (changed) log(githubLoginLine.check(userId, changed.result, changed.reason));
  }
}

/** Đọc GitHub login của chính người gọi (D-2), tra lười khi cần. Dùng bởi `GET /api/account/github-login` và chuông. */
export class GetGitHubLogin {
  constructor(private readonly lookups: GitHubLoginLookups) {}

  /** `null` khi không có tài khoản. */
  async get(userId: UserId): Promise<GitHubLoginView | null> {
    const snapshot = await this.lookups.current(userId);
    return snapshot === null ? null : viewOf(snapshot);
  }

  /** GitHub identity cho tool (D-5): `matched` kèm login GitHub trả về; `not_found` và `unchecked` đều là `unmatched`. */
  async identityOf(userId: UserId): Promise<GitHubIdentity> {
    const view = await this.get(userId);
    return view !== null && view.status.state === "matched" ? { state: "matched", login: view.status.githubLogin } : { state: "unmatched" };
  }
}

export type SetGitHubLoginResult =
  | { readonly ok: true; readonly view: GitHubLoginView }
  | { readonly ok: false; readonly error: "invalid_github_login" | "account_not_found" };

/** Lưu GitHub login của chính người gọi (D-1, D-2) rồi luôn tra lại (bỏ qua `checkDue`). `null`/rỗng/trùng username = dùng username. */
export class SetGitHubLogin {
  constructor(
    private readonly deps: Pick<GitHubLoginDeps, "accounts" | "unitOfWork" | "log">,
    private readonly lookups: GitHubLoginLookups,
  ) {}

  async set(userId: UserId, input: string | null): Promise<SetGitHubLoginResult> {
    const { accounts, unitOfWork, log } = this.deps;
    const saved = unitOfWork.run(() => {
      const account = accounts.findById(userId);
      if (account === null) return { ok: false as const, error: "account_not_found" as const };
      const parsed = parseGitHubLoginInput(input ?? "", account.username);
      if (!parsed.ok) return parsed;
      accounts.setGitHubLogin(userId, parsed.githubLogin);
      return { ok: true as const, source: parsed.githubLogin === null ? ("username" as const) : ("custom" as const) };
    });
    if (!saved.ok) return saved;
    log(githubLoginLine.set(userId, saved.source));
    const snapshot = await this.lookups.current(userId, true);
    if (snapshot === null) return { ok: false, error: "account_not_found" };
    return { ok: true, view: viewOf(snapshot) };
  }
}
