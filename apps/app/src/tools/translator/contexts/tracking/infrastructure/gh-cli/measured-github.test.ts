import { expect, it } from "vitest";
import type { ExternalCalls } from "../../../../../../shared/ports/external-calls.port.ts";
import { GitHubFailure, type GitHubGateway } from "../../../../shared/ports/github-gateway.port.ts";
import { measuredGitHub } from "./measured-github.ts";

async function outcomeOf(result: unknown) {
  const seen: unknown[] = [];
  const calls: ExternalCalls = { start: (service, tool) => (outcome) => void seen.push([service, tool, outcome]) };
  const github = { findUser: async () => (result instanceof Error ? Promise.reject(result) : result) } as unknown as GitHubGateway;
  const passed = await measuredGitHub(github, calls).findUser("an").catch((e: unknown) => e);
  expect(passed).toBe(result);
  return seen;
}

it("222 AC-3 GitHub: trả lời được (kể cả board không có) thì không hỏng; mất mạng hay mất đăng nhập là hỏng; kết quả đi qua nguyên vẹn", async () => {
  expect(await outcomeOf(null)).toEqual([["github", "translator", "ok"]]);
  expect(await outcomeOf(new GitHubFailure("project_not_found"))).toEqual([["github", "translator", "ok"]]);
  for (const e of [new GitHubFailure("network"), new GitHubFailure("not_authenticated"), new Error("lạ")]) expect(await outcomeOf(e)).toEqual([["github", "translator", "failed"]]);
});
