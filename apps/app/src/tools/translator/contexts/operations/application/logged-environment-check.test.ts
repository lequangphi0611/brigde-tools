import { describe, expect, it } from "vitest";
import type { EnvironmentReport } from "../domain/environment-report.ts";
import { createLoggedEnvironmentCheck } from "./logged-environment-check.ts";

const report: EnvironmentReport = {
  checkedAt: "2026-12-01T00:00:00.000Z",
  github: { status: "ok", login: "u" },
  claudeCli: { status: "ok", version: "1" },
  ai: { provider: "claude-cli" },
};

describe("createLoggedEnvironmentCheck", () => {
  it("lời gọi chồng chung một lần chạy và chỉ in một dòng [check]", async () => {
    const lines: string[] = [];
    let runs = 0;
    const check = createLoggedEnvironmentCheck({ run: async () => (runs++, report), log: (l) => lines.push(l) });
    const [a, b] = await Promise.all([check(), check()]);
    expect(a).toBe(report);
    expect(b).toBe(report);
    expect(runs).toBe(1);
    expect(lines).toEqual(["[check] gh=OK claude=OK provider=claude-cli"]);
  });

  it("lần kiểm sau (không chồng) in dòng mới", async () => {
    const lines: string[] = [];
    const check = createLoggedEnvironmentCheck({ run: async () => report, log: (l) => lines.push(l) });
    await check();
    await check();
    expect(lines).toHaveLength(2);
  });

  it("shouldLog trả false lúc kiểm xong thì không in nhưng vẫn trả report", async () => {
    const lines: string[] = [];
    const check = createLoggedEnvironmentCheck({ run: async () => report, log: (l) => lines.push(l) });
    expect(await check({ shouldLog: () => false })).toBe(report);
    expect(lines).toEqual([]);
  });
});
