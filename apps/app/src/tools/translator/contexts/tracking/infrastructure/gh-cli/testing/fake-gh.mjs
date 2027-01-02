#!/usr/bin/env node
// Thay lệnh `gh` trong test (không bao giờ gọi GitHub). Chỉ hiểu `api graphql --input -`.
// Cấu hình bằng biến môi trường (adapter thật kế thừa process.env nên đi xuống được):
//   FAKE_GH_FIXTURE  đường dẫn file JSON kiểu GitHubFixture (test-harness/github-fixture.ts)
//   FAKE_GH_MODE     ok (mặc định) · partial (như ok; id không có trong fixture luôn trả null + errors + exit 1)
//                    · auth · scope · scope-partial (data null + errors INSUFFICIENT_SCOPES, exit 1; với IssueDetails: mọi node null)
//                    · error-partial (IssueByNumber: repository null + errors FORBIDDEN; UserLookup: user null + FORBIDDEN; exit 1) · auth-partial (IssueDetails: mọi node null + errors Bad credentials, exit 1) · project-null · not-resolved · unsupported · network · hang · hang-grandchild · fail
//                    · garbage · bad-shape · huge (FAKE_GH_HUGE_BYTES, mặc định 33 MiB)
//                    · user-null (110: UserLookup trả user null, không errors, exit 0) · assignees-unsupported (110: ScanProject có `assignees` → lỗi field, exit 1)
//                    · sub-issues-missing (053: introspection không có subIssues/parent/subIssuesSummary/trackedIssues/trackedInIssues, mutation addSubIssue; query có chúng → lỗi field, exit 1)
//                    · tracked-missing (053: chỉ thiếu trackedIssues/trackedInIssues) · sub-issues-disabled (053: introspection có đủ, query có field sub-issue → lỗi, exit 1)
//                    · labels-unsupported (135a: query có `labels(` → lỗi field, exit 1; query khác bình thường)
//   FAKE_GH_VIEWER_LOGIN  (110) login của tài khoản gh giả (Viewer, UserLookup); mặc định `fake-user`
//   FAKE_GH_RECORD   file JSONL: mỗi lần gọi một dòng { argv, stdin, operationName, env }
// Nhận diện query qua `operationName` trong body stdin: ScanProject · DescribeProject (013b) · IssueDetails · IssueComments · IssueByNumber · Viewer (009: login `fake-user`;
// scope-partial → viewer.projectsV2 null + INSUFFICIENT_SCOPES, exit 1; unsupported → `projectsV2` không tồn tại trên viewer) · UserLookup (110).
// ScanProject (110): query có chữ `assignees` → mỗi Issue thêm `assignees { totalCount nodes { login } }` (nodes tối đa 20) từ fixture.
// UserLookup (110): login khớp không phân biệt hoa thường (giả định của fake) với `fake-user`, `fixture.users` hoặc owner của fixture
// `ownerType: "user"` → user { login gốc }; không khớp → user null + NOT_FOUND "Could not resolve to a User …", exit 1.
// SubIssueSchema (053): introspection `Issue`/`Mutation` (tracked issues trả là deprecated). SubIssueScan (053): như ScanProject, thêm
// `parent`, `subIssues`, `subIssuesSummary`, `trackedIssues`, `trackedInIssues`, `body` khi query có, từ `fixture.subIssues`/`trackedIssues`.
// ScanProject (054a): query có ` subIssues(first: 50) { totalCount pageInfo` (quét kèm quan hệ của poller) → mỗi Issue thêm `parent` và
// `subIssues { totalCount pageInfo nodes }` (50 con đầu, node `id number url title state repository`) từ `fixture.subIssues`; con trong
// `extraIssues` lấy state ở `fixture.extraIssueStates` (mặc định OPEN); id không có → null. SubIssuePage (054a): trang con tiếp theo
// theo `node(id:)` + cursor. Mode `sub-page-error`: SubIssuePage trả node null + errors FORBIDDEN, exit 1; `sub-page-bad-shape`: hình sai.
// LabelScan (135a): như ScanProject (gồm quan hệ 054a khi query có); query có `labels(` → mỗi Issue thêm
// `labels { totalCount nodes { name } }` (nodes tối đa 20) từ `fixture.labels` (nodeId → tên label; vắng = không label).
// Phân trang: items 100/trang, comment 100/trang, sub-issue 50/trang; cursor là chuỗi "c<offset>".
import { appendFileSync, readFileSync } from "node:fs";

const PAGE = 100;
const argv = process.argv.slice(2);
const mode = process.env.FAKE_GH_MODE ?? "ok";
const viewerLogin = process.env.FAKE_GH_VIEWER_LOGIN ?? "fake-user";

let stdin = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (stdin += c));
process.stdin.on("end", () => main().catch((e) => fail(`fake-gh internal: ${e?.message}`, 99)));

function fail(stderr, code = 1, stdout = "") {
  if (stdout) process.stdout.write(stdout);
  process.stderr.write(stderr + "\n");
  process.exit(code);
}

async function main() {
  let body;
  try {
    body = JSON.parse(stdin);
  } catch {
    body = {};
  }
  const operationName = body.operationName;
  const record = process.env.FAKE_GH_RECORD;
  if (record) {
    const env = {};
    for (const k of ["GH_HOST", "GH_PROMPT_DISABLED", "GH_NO_UPDATE_NOTIFIER", "NO_COLOR"]) env[k] = process.env[k];
    appendFileSync(record, JSON.stringify({ argv, stdin, operationName, env }) + "\n");
  }

  if (argv.join(" ") !== "api graphql --input -") fail("fake-gh: unexpected arguments", 64);

  if (operationName === "Viewer") {
    if (mode === "unsupported") return fail("gh: Field 'projectsV2' doesn't exist on type 'User'", 1);
    if (mode === "scope-partial") {
      process.stdout.write(JSON.stringify({ data: { viewer: { login: "fake-user", projectsV2: null } }, errors: [{ type: "INSUFFICIENT_SCOPES", path: ["viewer", "projectsV2"], message: "Your token has not been granted the required scopes to execute this query. The 'projectsV2' field requires one of the following scopes: ['read:project']" }] }));
      process.stderr.write("gh: Your token has not been granted the required scopes to execute this query.\n");
      process.exit(1);
    }
  }

  switch (mode) {
    case "auth":
      return fail("To get started with GitHub CLI, please run:  gh auth login", 4);
    case "scope":
      return fail("error: your authentication token is missing required scopes [read:project]\nINSUFFICIENT_SCOPES", 1);
    case "not-resolved":
      return fail("gh: Could not resolve to an Organization with the login of 'x'.", 1);
    case "unsupported":
      return fail("gh: Field 'projectV2' doesn't exist on type 'Organization'", 1);
    case "network":
      return fail("error connecting: dial tcp: lookup host: i/o timeout", 1);
    case "fail":
      return fail("something unexpected happened", 1);
    case "garbage":
      process.stdout.write("this is not json {{{");
      return;
    case "bad-shape":
      process.stdout.write(JSON.stringify({ data: { unexpected: 1 } }));
      return;
    case "huge": {
      const chunk = "x".repeat(1024 * 1024);
      const n = Number(process.env.FAKE_GH_HUGE_BYTES ?? 33 * 1024 * 1024) / chunk.length;
      for (let i = 0; i < n; i++) process.stdout.write(chunk);
      return;
    }
    case "hang-grandchild": {
      // Process con giữ pipe stdout/stderr (kế thừa) và sống lâu hơn gh: kill gh không làm 'close' phát ra.
      const { spawn } = await import("node:child_process");
      spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)"], { stdio: "inherit", detached: true }).unref();
      setInterval(() => {}, 1000);
      return;
    }
    case "hang":
      setInterval(() => {}, 1000);
      return;
  }

  const fixture = JSON.parse(readFileSync(process.env.FAKE_GH_FIXTURE, "utf8"));
  const v = body.variables ?? {};
  const query = String(body.query ?? "");
  if (operationName === "Viewer") return out({ viewer: { login: viewerLogin, projectsV2: { totalCount: 0 } } });
  if (operationName === "ScanProject" || operationName === "LabelScan") return scan(fixture, v, query);
  if (operationName === "DescribeProject") return describe(fixture, v, query);
  if (operationName === "IssueDetails") return details(fixture, v, issueNode);
  // IssueStates (230): như IssueDetails nhưng chỉ `id state updatedAt`; state của issue ngoài board ở `fixture.extraIssueStates`.
  if (operationName === "IssueStates") return details(fixture, v, (i) => ({ __typename: "Issue", id: i.nodeId, state: stateOf(fixture, i.nodeId), updatedAt: i.updatedAt }));
  if (operationName === "IssueComments") return comments(fixture, v);
  if (operationName === "IssueByNumber") return byNumber(fixture, v);
  if (operationName === "UserLookup") return userLookup(fixture, v);
  if (operationName === "SubIssueSchema") return subIssueSchema();
  if (operationName === "SubIssueScan") return subIssueScan(fixture, v, query);
  if (operationName === "SubIssuePage") return subIssuePage(fixture, v);
  fail(`fake-gh: unknown operationName`, 65);
}

function out(data, errors) {
  process.stdout.write(JSON.stringify(errors ? { data, errors } : { data }));
  if (errors) {
    process.stderr.write("gh: Could not resolve to a node with the global id\n");
    process.exit(1);
  }
}

function allIssues(fixture) {
  const map = new Map();
  for (const i of fixture.extraIssues ?? []) map.set(i.nodeId, i);
  for (const it of fixture.items) if (it.kind === "issue") map.set(it.issue.nodeId, it.issue);
  return map;
}

function offset(cursor) {
  return cursor ? Number(String(cursor).slice(1)) : 0;
}

function page(list, cursor) {
  const start = offset(cursor);
  const nodes = list.slice(start, start + PAGE);
  const end = start + nodes.length;
  return { nodes, pageInfo: { hasNextPage: end < list.length, endCursor: end < list.length ? `c${end}` : null } };
}

function scan(fixture, v, query) {
  const ownerKey = /\buser\s*\(/.test(query) && !/\borganization\s*\(/.test(query) ? "user" : "organization";
  const withAssignees = /\bassignees\b/.test(query);
  if (withAssignees && mode === "assignees-unsupported") return fail("gh: Field 'assignees' doesn't exist on type 'Issue'", 1);
  const withLabels = /\blabels\(/.test(query);
  if (withLabels && mode === "labels-unsupported") return fail("gh: Field 'labels' doesn't exist on type 'Issue'", 1);
  if (mode === "project-null") return out({ [ownerKey]: { projectV2: null } });
  if (mode === "scope-partial") {
    // GraphQL thật khi thiếu scope: data có projectV2 null kèm errors INSUFFICIENT_SCOPES, gh thoát mã 1.
    process.stdout.write(JSON.stringify({ data: { [ownerKey]: { projectV2: null } }, errors: [{ type: "INSUFFICIENT_SCOPES", message: "Your token has not been granted the required scopes to execute this query. The 'id' field requires one of the following scopes: ['read:project']" }] }));
    process.stderr.write("gh: Your token has not been granted the required scopes to execute this query.\n");
    process.exit(1);
  }
  const withStatus = v.withStatus === true && typeof v.statusField === "string";
  const sf = fixture.statusField;
  const { nodes, pageInfo } = page(fixture.items, v.cursor);
  const items = nodes.map((it) => {
    const base = { updatedAt: it.kind === "issue" ? (it.itemUpdatedAt ?? "2026-01-01T00:00:00Z") : "2026-01-01T00:00:00Z" };
    if (it.kind === "inaccessible") return { ...base, content: null };
    if (it.kind === "pullRequest") return { ...base, content: { __typename: "PullRequest" } };
    if (it.kind === "draftIssue") return { ...base, content: { __typename: "DraftIssue" } };
    const node = {
      ...base,
      content: { __typename: "Issue", id: it.issue.nodeId, updatedAt: it.issue.updatedAt, state: it.state ?? "OPEN", number: it.issue.number, url: it.issue.url, title: it.issue.title, repository: { nameWithOwner: it.issue.repo } },
    };
    if (withAssignees) node.content.assignees = { totalCount: it.issue.assignees.length, nodes: it.issue.assignees.slice(0, 20).map((login) => ({ login })) };
    if (withLabels) {
      const names = fixture.labels?.[it.issue.nodeId] ?? [];
      node.content.labels = { totalCount: names.length, nodes: names.slice(0, 20).map((name) => ({ name })) };
    }
    if (/^query SubIssueScan\b/.test(query)) Object.assign(node.content, relationFields(fixture, it.issue, query));
    else if (SCAN_RELATIONS_054A.test(query)) Object.assign(node.content, scanRelations(fixture, it.issue.nodeId));
    if (withStatus) {
      const matches = sf && sf.name === v.statusField;
      const opt = matches && sf.kind === "single_select" && it.status ? sf.options.find((o) => o.name === it.status) : undefined;
      node.fieldValueByName = opt
        ? { __typename: "ProjectV2ItemFieldSingleSelectValue", name: opt.name, optionId: opt.optionId }
        : matches && sf.kind === "text" && it.status
          ? { __typename: "ProjectV2ItemFieldTextValue" }
          : null;
    }
    return node;
  });
  const projectV2 = { items: { pageInfo, nodes: items } };
  if (fixture.project?.title !== undefined && /\btitle\b/.test(query)) projectV2.title = fixture.project.title;
  if (withStatus && !v.cursor) {
    const matches = sf && sf.name === v.statusField;
    projectV2.field = matches ? { __typename: sf.kind === "single_select" ? "ProjectV2SingleSelectField" : "ProjectV2Field" } : null;
  }
  out({ [ownerKey]: { projectV2 } });
}

// DescribeProject (013b): cùng fixture với ScanProject; project khác `fixture.project` (owner không phân biệt hoa thường) → projectV2 null.
function describe(fixture, v, query) {
  const ownerKey = /\buser\s*\(/.test(query) && !/\borganization\s*\(/.test(query) ? "user" : "organization";
  if (mode === "project-null") return out({ [ownerKey]: { projectV2: null } });
  if (mode === "scope-partial") {
    process.stdout.write(JSON.stringify({ data: { [ownerKey]: { projectV2: null } }, errors: [{ type: "INSUFFICIENT_SCOPES", message: "Your token has not been granted the required scopes to execute this query. The 'id' field requires one of the following scopes: ['read:project']" }] }));
    process.stderr.write("gh: Your token has not been granted the required scopes to execute this query.\n");
    process.exit(1);
  }
  const p = fixture.project;
  if (String(p.owner).toLowerCase() !== String(v.owner).toLowerCase() || p.number !== v.number) return out({ [ownerKey]: { projectV2: null } });
  const sf = fixture.statusField;
  const nodes = fixture.items.slice(0, PAGE).map((it) => {
    if (it.kind === "inaccessible") return { content: null };
    if (it.kind === "pullRequest") return { content: { __typename: "PullRequest" } };
    if (it.kind === "draftIssue") return { content: { __typename: "DraftIssue" } };
    return { content: { __typename: "Issue", repository: { nameWithOwner: it.issue.repo } } };
  });
  const projectV2 = {
    fields: { nodes: sf ? [sf.kind === "single_select" ? { __typename: "ProjectV2SingleSelectField", name: sf.name, options: sf.options.map((o) => ({ name: o.name })) } : { __typename: "ProjectV2Field" }] : [] },
    items: { totalCount: fixture.items.length, nodes },
  };
  if (p.title !== undefined && /\btitle\b/.test(query)) projectV2.title = p.title;
  out({ [ownerKey]: { projectV2 } });
}

function issueNode(i) {
  const sorted = [...i.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const p = page(sorted.map(commentNode), null);
  return {
    id: i.nodeId,
    number: i.number,
    url: i.url,
    title: i.title,
    body: i.body,
    updatedAt: i.updatedAt,
    repository: { nameWithOwner: i.repo },
    assignees: { nodes: i.assignees.map((login) => ({ login })) },
    comments: { totalCount: sorted.length, pageInfo: p.pageInfo, nodes: p.nodes },
  };
}

function commentNode(c) {
  return { id: c.nodeId, author: c.author === null ? null : { login: c.author }, body: c.body, createdAt: c.createdAt, updatedAt: c.updatedAt };
}

function stateOf(fixture, nodeId) {
  const item = fixture.items.find((it) => it.kind === "issue" && it.issue.nodeId === nodeId);
  return item ? (item.state ?? "OPEN") : (fixture.extraIssueStates?.[nodeId] ?? "OPEN");
}

function details(fixture, v, toNode) {
  const known = allIssues(fixture);
  const ids = Array.isArray(v.ids) ? v.ids : [];
  if (mode === "scope-partial" || mode === "auth-partial") {
    // Lỗi do token: GraphQL trả mọi node null kèm errors, gh thoát mã 1 — không được coi là "id không còn".
    const message = mode === "scope-partial"
      ? "Your token has not been granted the required scopes to execute this query. INSUFFICIENT_SCOPES"
      : "Bad credentials";
    return out({ nodes: ids.map(() => null) }, ids.map((_, i) => ({ type: mode === "scope-partial" ? "INSUFFICIENT_SCOPES" : "UNAUTHORIZED", path: ["nodes", i], message })));
  }
  const nodes = ids.map((id) => (known.has(id) ? toNode(known.get(id)) : null));
  const errors = ids.filter((id) => !known.has(id)).map((id) => ({ type: "NOT_FOUND", path: ["nodes", ids.indexOf(id)], message: `Could not resolve to a node with the global id of '${id}'` }));
  out({ nodes }, errors.length ? errors : undefined);
}

function comments(fixture, v) {
  const i = allIssues(fixture).get(v.id);
  if (!i) return out({ node: null }, [{ type: "NOT_FOUND", message: "Could not resolve to a node" }]);
  const sorted = [...i.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const p = page(sorted.map(commentNode), v.cursor);
  out({ node: { comments: { pageInfo: p.pageInfo, nodes: p.nodes } } });
}

function byNumber(fixture, v) {
  if (mode === "error-partial") {
    // Lỗi không phải NOT_FOUND (vd. FORBIDDEN, rate limit): repository null kèm errors, gh thoát mã 1.
    return out({ repository: null }, [{ type: "FORBIDDEN", path: ["repository"], message: "Resource not accessible" }]);
  }
  if (mode === "scope-partial" || mode === "auth-partial") {
    const scope = mode === "scope-partial";
    return out({ repository: null }, [{ type: scope ? "INSUFFICIENT_SCOPES" : "UNAUTHORIZED", path: ["repository"], message: scope ? "Your token has not been granted the required scopes to execute this query. INSUFFICIENT_SCOPES" : "Bad credentials" }]);
  }
  const repo = `${v.owner}/${v.name}`;
  const issues = [...allIssues(fixture).values()];
  if (!issues.some((i) => i.repo === repo)) {
    return out({ repository: null }, [{ type: "NOT_FOUND", path: ["repository"], message: `Could not resolve to a Repository with the name '${repo}'.` }]);
  }
  const found = issues.find((i) => i.repo === repo && i.number === v.number);
  if (!found) {
    return out({ repository: { issue: null } }, [{ type: "NOT_FOUND", path: ["repository", "issue"], message: `Could not resolve to an Issue with the number of ${v.number}.` }]);
  }
  out({ repository: { issue: issueNode(found) } });
}

// UserLookup (110). Hoa thường: fake coi là không phân biệt (giả định; GHES thật trả lời ở trường selfUpper của spike).
function userLookup(fixture, v) {
  if (mode === "error-partial") return out({ user: null }, [{ type: "FORBIDDEN", path: ["user"], message: "Resource not accessible" }]);
  if (mode === "user-null") return out({ user: null });
  const login = String(v.login ?? "");
  const known = [viewerLogin, ...(fixture.users ?? [])];
  if (fixture.project?.ownerType === "user") known.push(fixture.project.owner);
  const hit = known.find((k) => String(k).toLowerCase() === login.toLowerCase());
  if (hit !== undefined) return out({ user: { login: hit } });
  out({ user: null }, [{ type: "NOT_FOUND", path: ["user"], message: `Could not resolve to a User with the login of '${login}'.` }]);
}

// ---- 053: Sub-issues ----
const NATIVE_FIELDS = ["subIssues", "parent", "subIssuesSummary"];
const TRACKED_FIELDS = ["trackedIssues", "trackedInIssues"];
const FIELD_IN_QUERY = { subIssues: " subIssues(", parent: " parent {", subIssuesSummary: " subIssuesSummary {", trackedIssues: " trackedIssues(", trackedInIssues: " trackedInIssues(" };

function missingFields() {
  if (mode === "sub-issues-missing") return [...NATIVE_FIELDS, ...TRACKED_FIELDS];
  if (mode === "tracked-missing") return TRACKED_FIELDS;
  return [];
}

function subIssueSchema() {
  const missing = missingFields();
  const base = ["id", "number", "title", "body", "updatedAt", "state", "url", "repository", "assignees", "comments"].map((name) => ({ name, isDeprecated: false }));
  const native = NATIVE_FIELDS.filter((f) => !missing.includes(f)).map((name) => ({ name, isDeprecated: false }));
  const tracked = TRACKED_FIELDS.filter((f) => !missing.includes(f)).map((name) => ({ name, isDeprecated: true }));
  const mutation = [{ name: "addComment", isDeprecated: false }, ...(mode === "sub-issues-missing" ? [] : ["addSubIssue", "removeSubIssue"].map((name) => ({ name, isDeprecated: false })))];
  out({ issue: { fields: [...base, ...native, ...tracked] }, mutation: { fields: mutation } });
}

function subIssueScan(fixture, v, query) {
  for (const f of missingFields()) if (query.includes(FIELD_IN_QUERY[f])) return fail(`gh: Field '${f}' doesn't exist on type 'Issue'`, 1);
  if (mode === "sub-issues-disabled" && NATIVE_FIELDS.some((f) => query.includes(FIELD_IN_QUERY[f]))) return fail("gh: Sub-issues are not available for this repository", 1);
  return scan(fixture, v, query);
}

function relationFields(fixture, issue, query) {
  const known = allIssues(fixture);
  const stateOf = (id) => fixture.items.find((it) => it.kind === "issue" && it.issue.nodeId === id)?.state ?? "OPEN";
  const ref = (id) => (known.has(id) ? { id, number: known.get(id).number, repository: { nameWithOwner: known.get(id).repo } } : null);
  const list = (map, id) => {
    const ids = (map ?? {})[id] ?? [];
    return { totalCount: ids.length, nodes: ids.slice(0, 50).map(ref) };
  };
  const id = issue.nodeId;
  const extra = {};
  if (query.includes(FIELD_IN_QUERY.parent)) {
    const parent = Object.entries(fixture.subIssues ?? {}).find(([, kids]) => kids.includes(id));
    extra.parent = parent ? ref(parent[0]) : null;
  }
  if (query.includes(FIELD_IN_QUERY.subIssues)) extra.subIssues = list(fixture.subIssues, id);
  if (query.includes(FIELD_IN_QUERY.subIssuesSummary)) {
    const kids = (fixture.subIssues ?? {})[id] ?? [];
    extra.subIssuesSummary = { total: kids.length, completed: kids.filter((k) => stateOf(k) === "CLOSED").length };
  }
  if (query.includes(FIELD_IN_QUERY.trackedIssues)) extra.trackedIssues = list(fixture.trackedIssues, id);
  if (query.includes(FIELD_IN_QUERY.trackedInIssues)) extra.trackedInIssues = { totalCount: Object.values(fixture.trackedIssues ?? {}).filter((ids) => ids.includes(id)).length };
  if (/\bbody\b/.test(query)) extra.body = issue.body;
  return extra;
}

// ---- 054a: quan hệ trong query quét của poller + trang con ----
const SUB_PAGE = 50;
const SCAN_RELATIONS_054A = / subIssues\(first: 50\) \{ totalCount pageInfo/;

function relatedNode(fixture, id) {
  const known = allIssues(fixture);
  if (!known.has(id)) return null;
  const i = known.get(id);
  const item = fixture.items.find((it) => it.kind === "issue" && it.issue.nodeId === id);
  const state = item ? (item.state ?? "OPEN") : (fixture.extraIssueStates?.[id] ?? "OPEN");
  return { id, number: i.number, url: i.url, title: i.title, state, repository: { nameWithOwner: i.repo } };
}

function subIssuePageOf(fixture, id, cursor) {
  const kids = (fixture.subIssues ?? {})[id] ?? [];
  const start = offset(cursor);
  const end = Math.min(kids.length, start + SUB_PAGE);
  return { pageInfo: { hasNextPage: end < kids.length, endCursor: end < kids.length ? `c${end}` : null }, nodes: kids.slice(start, end).map((k) => relatedNode(fixture, k)) };
}

function scanRelations(fixture, id) {
  const parent = Object.entries(fixture.subIssues ?? {}).find(([, kids]) => kids.includes(id));
  const kids = (fixture.subIssues ?? {})[id] ?? [];
  return { parent: parent ? relatedNode(fixture, parent[0]) : null, subIssues: { totalCount: kids.length, ...subIssuePageOf(fixture, id, null) } };
}

function subIssuePage(fixture, v) {
  if (mode === "sub-page-error") return out({ node: null }, [{ type: "FORBIDDEN", path: ["node"], message: "Resource not accessible" }]);
  if (mode === "sub-page-bad-shape") return out({ node: { subIssues: { nodes: "x" } } });
  if (!allIssues(fixture).has(v.id)) return out({ node: null }, [{ type: "NOT_FOUND", path: ["node"], message: "Could not resolve to a node" }]);
  out({ node: { subIssues: subIssuePageOf(fixture, v.id, v.cursor) } });
}
