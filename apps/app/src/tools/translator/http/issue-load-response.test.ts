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

describe("117 AC-11, 118 AC-12, 120a, 120b, 119 helper scopedRoute", () => {
  const source = readFileSync(new URL("./translator-api.ts", import.meta.url), "utf8");
  it("mức scoped chỉ khai một chỗ (trong scopedRoute); handler scoped không gọi projectScopeOf trực tiếp", () => {
    expect(source.match(/access: "scoped"/g)).toHaveLength(1);
    expect(source).toMatch(/const scopedRoute = [^\n]*\n?[^\n]*access: "scoped"/);
    const scoped = [
      "POST /api/issues/:id/translate-now",
      "POST /api/issues/open-by-url",
      "POST /api/issues/:id/load",
      "POST /api/projects/inspect",
      "POST /api/projects",
      "POST /api/projects/self-grant",
      "DELETE /api/projects/:seq",
      "POST /api/projects/:seq/close-rule/inspect",
      "PUT /api/projects/:seq/close-rule",
    ];
    // Lời gọi viết một dòng hoặc xuống dòng sau `scopedRoute(`.
    const calls = [...source.matchAll(/scopedRoute\(\s*"(\w+)",\s*"([^"]+)"/g)];
    expect(calls.map((m) => `${m[1]} ${m[2]}`)).toEqual(scoped);
    for (const m of calls) {
      // Handler kết thúc ở `});` (một dòng) hoặc `);` (lời gọi xuống dòng) đầu tiên ở mức thụt hai khoảng.
      const ends = ["\n  });", "\n  );"].map((e) => source.indexOf(e, m.index)).filter((i) => i !== -1);
      const end = Math.min(...ends);
      expect(source.slice(m.index, end), `${m[1]} ${m[2]}`).not.toContain("projectScopeOf(");
    }
  });
});
