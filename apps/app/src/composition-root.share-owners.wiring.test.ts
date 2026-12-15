import { describe, expect, it } from "vitest";
import { shareOwnerDirectoryOf } from "./composition-root.ts";
import type { AccountSummary } from "./contexts/identity-access/application/list-accounts.ts";
import { accessOf, type UserAccess } from "./contexts/identity-access/domain/tool-access.ts";

// 100 D-5, AC-8: adapter `ShareOwnerDirectory` ở composition root = tài khoản còn, không khoá, được vào route đọc của Worklog Assistant.

const account = (id: number, username: string, role: "admin" | "member", lockedAt: string | null = null): AccountSummary => ({
  id, username, role, createdAt: "2026-12-01T00:00:00.000Z", lastLoginAt: null, passwordChangedAt: "2026-12-01T00:00:00.000Z", mustChangePassword: false, lockedAt, activeSessions: 0,
});

describe("100 shareOwnerDirectoryOf", () => {
  const accounts: AccountSummary[] = [];
  const grants = new Map<number, string[]>();
  const directory = shareOwnerDirectoryOf({
    listAccounts: { list: () => accounts },
    readAccess: { of: (u): UserAccess => accessOf(u.role, (grants.get(u.userId) ?? []).map((tool) => ({ tool, projects: null }))) },
  });
  const reset = () => {
    accounts.splice(0, accounts.length, account(1, "fake-user", "admin"), account(2, "mai", "member"), account(3, "an", "member"), account(4, "khach", "member"));
    grants.clear();
    grants.set(2, ["worklog-assistant"]).set(3, ["translator", "worklog-assistant"]).set(4, ["translator"]);
  };

  it("chỉ id được hỏi; admin luôn đủ; member cần quyền worklog-assistant; id không tồn tại vắng", () => {
    reset();
    expect([...directory.eligibleOwners([1, 2, 4, 99])]).toEqual([
      [1, "fake-user"],
      [2, "mai"],
    ]);
    expect(directory.eligibleOwners([])).toEqual(new Map());
  });

  it("khoá → vắng; mở khoá → có lại; thu hồi quyền → vắng; cấp lại → có; đổi username → tên mới ở lần đọc sau", () => {
    reset();
    accounts[1] = account(2, "mai", "member", "2026-12-10T00:00:00.000Z");
    expect(directory.eligibleOwners([2, 3]).has(2)).toBe(false);
    accounts[1] = account(2, "mai", "member");
    expect(directory.eligibleOwners([2]).get(2)).toBe("mai");
    grants.set(2, []);
    expect(directory.eligibleOwners([2]).has(2)).toBe(false);
    grants.set(2, ["worklog-assistant"]);
    accounts[1] = account(2, "mai-moi", "member");
    expect(directory.eligibleOwners([2]).get(2)).toBe("mai-moi");
    // Admin bị khoá cũng vắng.
    accounts[0] = account(1, "fake-user", "admin", "2026-12-10T00:00:00.000Z");
    expect(directory.eligibleOwners([1]).has(1)).toBe(false);
  });
});
