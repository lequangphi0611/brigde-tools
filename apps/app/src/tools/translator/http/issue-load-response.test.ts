import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ProjectScope } from "../../../shared/project-scope.ts";
import type { LoadIssueResult, OpenIssueResult } from "../contexts/tracking/application/load-issue-on-demand.ts";
import { loadIssueResponse, openIssueResponse } from "./issue-load-response.ts";

const ALL: ProjectScope = { kind: "all" };
const ONLY: ProjectScope = { kind: "only", projectIds: new Set(["org:fake/2"]) };

describe("117 AC-11 openIssueResponse (bảng D-3)", () => {
  const cases: Array<[OpenIssueResult, ReturnType<typeof openIssueResponse>, ReturnType<typeof openIssueResponse>]> = [
    [{ kind: "opened", issueId: "I_Z", events: 1 }, { status: 200, body: { issueId: "I_Z" } }, { status: 200, body: { issueId: "I_Z" } }],
    [{ kind: "invalid_url", reason: "invalid_url" }, { status: 400, body: { error: "invalid_url" } }, { status: 400, body: { error: "invalid_url" } }],
    [{ kind: "invalid_url", reason: "wrong_host" }, { status: 400, body: { error: "wrong_host" } }, { status: 400, body: { error: "wrong_host" } }],
    [{ kind: "invalid_url", reason: "not_issue_url" }, { status: 400, body: { error: "not_issue_url" } }, { status: 400, body: { error: "not_issue_url" } }],
    [{ kind: "issue_not_found" }, { status: 404, body: { error: "issue_not_found" } }, { status: 409, body: { error: "issue_not_on_board" } }],
    [{ kind: "issue_not_on_board" }, { status: 409, body: { error: "issue_not_on_board" } }, { status: 409, body: { error: "issue_not_on_board" } }],
    [{ kind: "out_of_scope" }, { status: 409, body: { error: "issue_not_on_board" } }, { status: 409, body: { error: "issue_not_on_board" } }],
    [
      { kind: "github_failed", reason: "not_authenticated" },
      { status: 502, body: { error: "github_failed", reason: "not_authenticated" } },
      { status: 502, body: { error: "github_failed", reason: "not_authenticated" } },
    ],
  ];
  it.each(cases)("%j → admin %j, member %j", (result, admin, member) => {
    expect(openIssueResponse(result, ALL)).toEqual(admin);
    expect(openIssueResponse(result, ONLY)).toEqual(member);
  });

  it("ba ca 409 của phạm vi only có thân giống hệt", () => {
    const bodies = (["issue_not_found", "issue_not_on_board", "out_of_scope"] as const).map((kind) => JSON.stringify(openIssueResponse({ kind }, ONLY)));
    expect(new Set(bodies).size).toBe(1);
  });
});

describe("117 AC-11 loadIssueResponse (bảng D-3)", () => {
  const cases: Array<[LoadIssueResult, ReturnType<typeof loadIssueResponse>]> = [
    [{ kind: "opened", issueId: "I_Z", events: 0 }, { status: 200, body: { issueId: "I_Z" } }],
    [{ kind: "issue_not_found" }, { status: 404, body: { error: "issue_not_found" } }],
    [{ kind: "out_of_scope" }, { status: 404, body: { error: "issue_not_found" } }],
    [{ kind: "issue_unavailable" }, { status: 404, body: { error: "issue_unavailable" } }],
    [{ kind: "github_failed", reason: "network" }, { status: 502, body: { error: "github_failed", reason: "network" } }],
  ];
  it.each(cases)("%j → %j với cả hai phạm vi", (result, expected) => {
    expect(loadIssueResponse(result, ALL)).toEqual(expected);
    expect(loadIssueResponse(result, ONLY)).toEqual(expected);
  });
});

describe("117 AC-11, 118 AC-12 helper scopedRoute", () => {
  const source = readFileSync(new URL("./translator-api.ts", import.meta.url), "utf8");
  it("mức scoped chỉ khai một chỗ (trong scopedRoute); handler scoped không gọi projectScopeOf trực tiếp", () => {
    expect(source.match(/access: "scoped"/g)).toHaveLength(1);
    expect(source).toMatch(/const scopedRoute = [^\n]*\n?[^\n]*access: "scoped"/);
    const scoped = ["/api/issues/:id/translate-now", "/api/issues/open-by-url", "/api/issues/:id/load", "/api/projects/inspect", "/api/projects"];
    const calls = [...source.matchAll(/scopedRoute\("(\w+)", "([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(calls).toEqual(scoped.map((p) => `POST ${p}`));
    for (const path of scoped) {
      const start = source.indexOf(`scopedRoute("POST", "${path}"`);
      const end = source.indexOf("\n  });", start);
      expect(source.slice(start, end), path).not.toContain("projectScopeOf(");
    }
  });
});
