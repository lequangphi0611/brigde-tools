import { describe, expect, it } from "vitest";
import { formatUserLine, temporaryPasswordLine, userAccountRow, userDbLine } from "./user-line.ts";

describe("060 user-line", () => {
  it("dòng chuẩn", () => {
    expect(formatUserLine("FAIL", "schema_outdated", "db=15", undefined, "need=16")).toBe("[user] FAIL schema_outdated db=15 need=16");
    expect(formatUserLine("CANCEL")).toBe("[user] CANCEL");
    expect(userDbLine("C:\\d\\app.db")).toBe("[user] db=C:\\d\\app.db");
    expect(temporaryPasswordLine("abcd-efgh-jkmn-pqrs")).toBe("[user] TEMP_PASSWORD abcd-efgh-jkmn-pqrs");
  });
  it("dòng tài khoản: giờ địa phương, never, yes/no", () => {
    const base = { id: 2, username: "bob", role: "member" as const, createdAt: "2026-12-01T03:00:00.000Z", passwordChangedAt: "x", lastLoginAt: null, mustChangePassword: true, lockedAt: null, activeSessions: 1 };
    expect(userAccountRow(base, 420)).toBe("  id=2 username=bob role=member must_change=yes locked=no sessions=1 last_login=never created=2026-12-01 10:00");
    expect(userAccountRow({ ...base, lastLoginAt: "2026-12-02T00:30:00.000Z", mustChangePassword: false }, 0)).toContain("must_change=no locked=no sessions=1 last_login=2026-12-02 00:30");
    expect(userAccountRow({ ...base, lockedAt: "2026-12-02T00:30:00.000Z" }, 0)).toContain("locked=yes");
  });
});
