import { z } from "zod";
import {
  GitHubFailure,
  type GitHubCommentSnapshot,
  type GitHubFailureReason,
  type GitHubGateway,
  type GitHubIssueSnapshot,
  type IssueDetails,
  type IssueRef,
  type IssueState,
  type IssueStates,
  type ProjectDescription,
  type ProjectIssueStamp,
  type ProjectRef,
  type ProjectScan,
  type RelatedIssueRef as ScanRelatedIssueRef,
  type ScanAssignees,
  type ScanLabels,
  type ScanOptions,
  type ScanRelations,
} from "../../../../shared/ports/github-gateway.port.ts";
import { DEFAULT_GH_CLI_CONFIG, runGhCli, type GhCliConfig } from "./gh-cli-runner.ts";

export type { ScanAssignees, ScanLabels };

// Adapter `GitHubGateway` qua `gh api graphql` (ADR-0010). Hai pha: quét board (chỉ nodeId + Issue.updatedAt + state
// + Status), rồi chi tiết theo lô. Owner, số project, cursor, id, tên field luôn là biến GraphQL, không ghép vào query.

/** Số id mỗi lần gọi `nodes(ids:)` (số đo máy thật: lô 25 ≈ 0,5 s). */
export const DETAIL_BATCH = 25;
const PAGE_SIZE = 100;

const COMMENT_FIELDS = "id author { login } body createdAt updatedAt";

/** 110/105: đoạn thêm vào nhánh `... on Issue` của query quét khi cần assignees (poller, `github-check --relevance/--assign-probe`). */
const SCAN_ASSIGNEES_FIELDS = " assignees(first: 20) { totalCount nodes { login } }";

/** 054a: số con mỗi trang (query quét và `SubIssuePage`), đúng số đã đo ở spike 053. */
export const SUB_ISSUE_PAGE = 50;
const RELATED_NODE = "id number url title state repository { nameWithOwner }";
/** 054a (ADR-0058 QĐ 3): đoạn thêm vào nhánh `... on Issue` của query quét khi `relations: true` (poller). */
const SCAN_RELATIONS_FIELDS = ` parent { ${RELATED_NODE} } subIssues(first: ${SUB_ISSUE_PAGE}) { totalCount pageInfo { hasNextPage endCursor } nodes { ${RELATED_NODE} } }`;

/** 054a: trang con tiếp theo của một cha có > 50 con (id, cursor là biến GraphQL). */
const SUB_ISSUE_PAGE_QUERY = `query SubIssuePage($id: ID!, $cursor: String) {
  node(id: $id) {
    ... on Issue { subIssues(first: ${SUB_ISSUE_PAGE}, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { ${RELATED_NODE} } } }
  }
}`;

/** 135a/135: đoạn thêm vào nhánh `... on Issue` ngay sau assignees: query đo `LabelScan` (135a) và query quét của poller (135). */
const SCAN_LABELS_FIELDS = " labels(first: 20) { totalCount nodes { name } }";

/**
 * `withAssignees: false` cho đúng chuỗi query như trước 110, từng byte (105: poller dùng `true`). `withRelations: false` giữ đúng chuỗi
 * như trước 054a (054a: poller dùng `true`). `withLabels: false` giữ đúng chuỗi như trước 135 (135: poller dùng `true`; đoạn label đứng
 * ngay sau assignees nên query của poller bằng query `LabelScan` đã đo ở 135a, khác tên operation).
 */
function scanQuery(
  ownerField: "organization" | "user",
  { withAssignees = false, withRelations = false, withLabels = false }: { withAssignees?: boolean; withRelations?: boolean; withLabels?: boolean } = {},
): string {
  return `query ScanProject($owner: String!, $number: Int!, $cursor: String, $statusField: String!, $withStatus: Boolean!) {
  ${ownerField}(login: $owner) {
    projectV2(number: $number) {
      title
      field(name: $statusField) @include(if: $withStatus) { __typename }
      items(first: ${PAGE_SIZE}, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          content { __typename ... on Issue { id updatedAt state number url title repository { nameWithOwner }${withAssignees ? SCAN_ASSIGNEES_FIELDS : ""}${withLabels ? SCAN_LABELS_FIELDS : ""}${withRelations ? SCAN_RELATIONS_FIELDS : ""} } }
          fieldValueByName(name: $statusField) @include(if: $withStatus) {
            __typename
            ... on ProjectV2ItemFieldSingleSelectValue { name optionId }
          }
        }
      }
    }
  }
}`;
}

/** 053: phần thêm vào nhánh `... on Issue` của query quét kèm quan hệ (chỉ `github-check --sub-issues/--sub-issue-probe`). */
export type RelationField = "parent" | "subIssues" | "subIssuesSummary" | "trackedIssues" | "trackedInIssues" | "body";
const RELATION_FIELDS: Readonly<Record<RelationField, string>> = {
  parent: " parent { id number repository { nameWithOwner } }",
  subIssues: " subIssues(first: 50) { totalCount nodes { id number repository { nameWithOwner } } }",
  subIssuesSummary: " subIssuesSummary { total completed }",
  trackedIssues: " trackedIssues(first: 50) { totalCount nodes { id number repository { nameWithOwner } } }",
  trackedInIssues: " trackedInIssues(first: 1) { totalCount }",
  body: " body",
};
const RELATION_ORDER: readonly RelationField[] = ["parent", "subIssues", "subIssuesSummary", "trackedIssues", "trackedInIssues", "body"];

/** 053: query quét của poller (kèm assignees) đổi tên thành `SubIssueScan` và thêm các field quan hệ được yêu cầu. `scanQuery` không đổi. */
function relationScanQuery(ownerField: "organization" | "user", fields: readonly RelationField[]): string {
  const extra = RELATION_ORDER.filter((f) => fields.includes(f)).map((f) => RELATION_FIELDS[f]).join("");
  return scanQuery(ownerField, { withAssignees: true }).replace("query ScanProject(", "query SubIssueScan(").replace(SCAN_ASSIGNEES_FIELDS, SCAN_ASSIGNEES_FIELDS + extra);
}

/**
 * 135a: query quét của poller (assignees + quan hệ 054a) đổi tên thành `LabelScan` và thêm `labels` ngay sau assignees.
 * `scanQuery` không đổi.
 */
function labelScanQuery(ownerField: "organization" | "user"): string {
  return scanQuery(ownerField, { withAssignees: true, withRelations: true })
    .replace("query ScanProject(", "query LabelScan(")
    .replace(SCAN_ASSIGNEES_FIELDS, SCAN_ASSIGNEES_FIELDS + SCAN_LABELS_FIELDS);
}

/** 053: introspection, gồm field deprecated (tracked issues bị GitHub đánh dấu bỏ dần, mặc định không hiện). */
const SUB_ISSUE_SCHEMA_QUERY = `query SubIssueSchema {
  issue: __type(name: "Issue") { fields(includeDeprecated: true) { name isDeprecated } }
  mutation: __type(name: "Mutation") { fields(includeDeprecated: true) { name isDeprecated } }
}`;

function describeQuery(ownerField: "organization" | "user"): string {
  return `query DescribeProject($owner: String!, $number: Int!) {
  ${ownerField}(login: $owner) {
    projectV2(number: $number) {
      title
      fields(first: 100) { nodes { __typename ... on ProjectV2SingleSelectField { name options { name } } } }
      items(first: ${PAGE_SIZE}) { totalCount nodes { content { __typename ... on Issue { repository { nameWithOwner } } } } }
    }
  }
}`;
}

const DETAILS_QUERY = `query IssueDetails($ids: [ID!]!) {
  nodes(ids: $ids) {
    __typename
    ... on Issue {
      id number url title body updatedAt
      repository { nameWithOwner }
      assignees(first: 20) { nodes { login } }
      comments(first: ${PAGE_SIZE}) { pageInfo { hasNextPage endCursor } totalCount nodes { ${COMMENT_FIELDS} } }
    }
  }
}`;

/** 230: chỉ trạng thái, không nội dung. */
const STATES_QUERY = `query IssueStates($ids: [ID!]!) {
  nodes(ids: $ids) {
    __typename
    ... on Issue { id state updatedAt }
  }
}`;

const ISSUE_BY_NUMBER_QUERY = `query IssueByNumber($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      id number url title body updatedAt
      repository { nameWithOwner }
      assignees(first: 20) { nodes { login } }
      comments(first: ${PAGE_SIZE}) { pageInfo { hasNextPage endCursor } totalCount nodes { ${COMMENT_FIELDS} } }
    }
  }
}`;

const VIEWER_QUERY = `query Viewer {
  viewer { login projectsV2(first: 1) { totalCount } }
}`;

/** 110: tra một login (biến GraphQL qua stdin, không ghép vào query). */
const USER_LOOKUP_QUERY = `query UserLookup($login: String!) {
  user(login: $login) { login }
}`;

/** Trần thời gian của `checkAccess` (một lần gọi nhẹ; không để trang tình trạng chờ lâu). */
const CHECK_ACCESS_TIMEOUT_MS = 20_000;

const COMMENTS_QUERY = `query IssueComments($id: ID!, $cursor: String) {
  node(id: $id) {
    ... on Issue { comments(first: ${PAGE_SIZE}, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { ${COMMENT_FIELDS} } } }
  }
}`;

const pageInfo = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });
const iso = z.string().min(1);

const scanItem = z.object({
  content: z.object({ __typename: z.string() }).loose().nullable(),
  fieldValueByName: z.object({ __typename: z.string() }).loose().nullable().optional(),
});
const scanProjectSchema = z.object({
  title: z.unknown().optional(),
  field: z.object({ __typename: z.string() }).nullable().optional(),
  items: z.object({ pageInfo, nodes: z.array(scanItem) }),
});
const describeField = z.object({ __typename: z.string() }).loose();
const describeProjectSchema = z.object({
  title: z.unknown().optional(),
  fields: z.object({ nodes: z.array(describeField.nullable()) }),
  items: z.object({
    totalCount: z.number().int().nonnegative(),
    nodes: z.array(z.object({ content: z.object({ __typename: z.string() }).loose().nullable() })),
  }),
});
const selectFieldNode = z.object({ name: z.string(), options: z.array(z.object({ name: z.string() })) });
const issueContent = z.object({
  id: z.string().min(1),
  updatedAt: iso,
  state: z.enum(["OPEN", "CLOSED"]),
  number: z.number().int(),
  url: z.string(),
  title: z.string(),
  repository: z.object({ nameWithOwner: z.string() }),
});
const scanAssignees = z.object({ totalCount: z.number().int().nonnegative(), nodes: z.array(z.object({ login: z.string() })) });
const scanLabels = z.object({ labels: z.object({ totalCount: z.number().int().nonnegative(), nodes: z.array(z.object({ name: z.string() })) }) });

/** 135a/135: `labels { totalCount nodes { name } }` của một Issue trong trang quét → `ScanLabels` (sai hình → `bad_output`). */
function readScanLabels(content: unknown): ScanLabels {
  const l = parse(scanLabels, content).labels;
  return { names: l.nodes.map((n) => n.name), total: l.totalCount };
}
const userLookupData = z.object({ user: z.object({ login: z.string().min(1) }).nullable() });
const singleSelect = z.object({ name: z.string(), optionId: z.string() });
const relatedRef = z.object({ id: z.string().min(1), number: z.number().int(), repository: z.object({ nameWithOwner: z.string() }) });
/** 054a: node cha/con của query quét kèm quan hệ. */
const scanRelatedNode = z.object({
  id: z.string().min(1),
  number: z.number().int(),
  url: z.string(),
  title: z.string(),
  state: z.enum(["OPEN", "CLOSED"]),
  repository: z.object({ nameWithOwner: z.string() }),
});
const scanSubIssuePage = z.object({ pageInfo, nodes: z.array(scanRelatedNode.nullable()) });
const scanRelationsSchema = z.object({ parent: scanRelatedNode.nullable(), subIssues: scanSubIssuePage.extend({ totalCount: z.number().int().nonnegative() }) });
const subIssuePageData = z.object({ node: z.object({ subIssues: scanSubIssuePage }).nullable() });
const relationList = z.object({ totalCount: z.number().int().nonnegative(), nodes: z.array(relatedRef.nullable()) });
const typeFields = z.object({ fields: z.array(z.object({ name: z.string(), isDeprecated: z.boolean() })).nullable() }).nullable();

const commentNode = z.object({
  id: z.string().min(1),
  author: z.object({ login: z.string() }).nullable(),
  body: z.string(),
  createdAt: iso,
  updatedAt: iso,
});
const issueNode = z.object({
  id: z.string().min(1),
  number: z.number().int(),
  url: z.string(),
  title: z.string(),
  body: z.string(),
  updatedAt: iso,
  repository: z.object({ nameWithOwner: z.string() }),
  assignees: z.object({ nodes: z.array(z.object({ login: z.string() })) }),
  comments: z.object({ pageInfo, nodes: z.array(commentNode) }),
});
const issueStateNode = z.object({ id: z.string().min(1), state: z.enum(["OPEN", "CLOSED"]), updatedAt: iso });
const detailsData = z.object({ nodes: z.array(z.record(z.string(), z.unknown()).nullable()) });
const byNumberData = z.object({ repository: z.object({ issue: z.record(z.string(), z.unknown()).nullable() }).nullable() });
const viewerData = z.object({ viewer: z.object({ login: z.string().min(1) }).loose() });
const commentsData = z.object({ node: z.object({ comments: z.object({ pageInfo, nodes: z.array(commentNode) }) }).nullable() });

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new GitHubFailure("bad_output", "shape");
  return r.data;
}

export interface DetailStats {
  /** Số lần gọi `nodes(ids:)` trong lần `fetchIssueDetails` này. */
  readonly detailCalls: number;
  /** Số lần gọi thêm để phân trang comment trong lần này. */
  readonly commentPages: number;
}

/** 110: `ProjectScan` kèm bảng `nodeId → assignees`. Login chỉ ở trong bộ nhớ của process `github-check`. */
export interface ProjectScanWithAssignees extends ProjectScan {
  readonly assignees: ReadonlyMap<string, ScanAssignees>;
}

/**
 * 110: kết quả tra một login. `ok` kèm login GitHub trả về; `not_found` khi mọi `errors[].type` là NOT_FOUND;
 * `null` khi `user` null mà không có errors; `err` cho mọi trường hợp khác (chỉ mã reason).
 */
export type UserLookupResult =
  | { readonly kind: "ok"; readonly login: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "null" }
  | { readonly kind: "err"; readonly reason: GitHubFailureReason };

/** 053: một issue liên quan (con, cha, issue được theo dõi). Chỉ ở trong bộ nhớ của process `github-check`. */
export interface RelatedIssueRef {
  readonly nodeId: string;
  readonly repo: string;
  readonly number: number;
}

/** 053: `total` = `totalCount`; `nodes` tối đa 50, `null` = node không đọc được. */
export interface RelationList {
  readonly total: number;
  readonly nodes: readonly (RelatedIssueRef | null)[];
}

/** 053: quan hệ của một Issue; trường vắng = không yêu cầu. */
export interface IssueRelations {
  readonly parent?: RelatedIssueRef | null;
  readonly subIssues?: RelationList;
  readonly subIssuesSummary?: { readonly total: number; readonly completed: number } | null;
  readonly trackedIssues?: RelationList;
  readonly trackedInTotal?: number;
  readonly body?: string;
}

/** 053: `ProjectScan` kèm bảng `nodeId → quan hệ`; `errorPages` = số trang có `errors` đi kèm `data`. */
export interface ProjectScanWithRelations extends ProjectScan {
  readonly relations: ReadonlyMap<string, IssueRelations>;
  readonly errorPages: number;
}

/** 135a: `ProjectScan` kèm bảng `nodeId → label`. Tên label chỉ ở trong bộ nhớ của process `github-check`. */
export interface ProjectScanWithLabels extends ProjectScan {
  readonly labels: ReadonlyMap<string, ScanLabels>;
}

/** 053: tên field của `Issue` và `Mutation` → `true` nếu deprecated. */
export interface SubIssueSchema {
  readonly issueFields: ReadonlyMap<string, boolean>;
  readonly mutationFields: ReadonlyMap<string, boolean>;
}

/** Tham số tuỳ chọn của vòng quét: query thay thế + đọc thêm từng Issue (053). Không truyền = đúng như trước. */
interface ScanExtra {
  readonly operationName: string;
  readonly query: string;
  onIssue(nodeId: string, content: Record<string, unknown>): void;
  onPage(partial: boolean): void;
}

export class GhCliGateway implements GitHubGateway {
  private readonly config: GhCliConfig;

  constructor(
    config: Partial<GhCliConfig> = {},
    private readonly detailBatch: number = DETAIL_BATCH,
  ) {
    this.config = { ...DEFAULT_GH_CLI_CONFIG, ...config };
  }

  /** 105: `options.assignees` chọn query có assignees (`ProjectIssueStamp.assignees`) hay đúng query trước 110. */
  async scanProject(project: ProjectRef, options: ScanOptions): Promise<ProjectScan> {
    const { assignees: _ignored, ...scan } = await this.scan(project, options.statusField, options.assignees, undefined, options.relations, options.labels === true);
    return scan;
  }

  /** 110 (chỉ `github-check`, ngoài port): như `scanProject(…, { assignees: true })` kèm bảng `nodeId → assignees`. */
  async scanProjectWithAssignees(project: ProjectRef, options: Pick<ScanOptions, "statusField">): Promise<ProjectScanWithAssignees> {
    return this.scan(project, options.statusField, true);
  }

  /** 053 (chỉ `github-check`, ngoài port): field của `Issue` và `Mutation` qua introspection (kể cả deprecated). */
  async introspectSubIssueSchema(): Promise<SubIssueSchema> {
    const { data, partial, failureHint } = await runGhCli(this.config, { operationName: "SubIssueSchema", query: SUB_ISSUE_SCHEMA_QUERY, variables: {} });
    if (partial) throw new GitHubFailure(failureHint ?? "process_failed");
    const d = parse(z.object({ issue: typeFields, mutation: typeFields }), data);
    const toMap = (t: z.infer<typeof typeFields>) => new Map((t?.fields ?? []).map((f) => [f.name, f.isDeprecated] as const));
    return { issueFields: toMap(d.issue), mutationFields: toMap(d.mutation) };
  }

  /**
   * 053 (chỉ `github-check`, ngoài port): như `scanProject(…, { assignees: true })` (cùng biến, cùng phân trang) nhưng
   * `operationName` `SubIssueScan` và thêm các field quan hệ trong `fields`. Chỉ đưa vào field mà introspection báo có.
   */
  async scanProjectWithRelations(project: ProjectRef, options: { readonly statusField: string | null; readonly fields: readonly RelationField[] }): Promise<ProjectScanWithRelations> {
    const want = new Set(options.fields);
    const relations = new Map<string, IssueRelations>();
    let errorPages = 0;
    const ownerField = project.ownerType === "org" ? "organization" : "user";
    const { assignees: _assignees, ...scan } = await this.scan(project, options.statusField, true, {
      operationName: "SubIssueScan",
      query: relationScanQuery(ownerField, options.fields),
      onPage: (partial) => void (partial && errorPages++),
      onIssue: (nodeId, content) => relations.set(nodeId, readRelations(content, want)),
    });
    return { ...scan, relations, errorPages };
  }

  /**
   * 135a (chỉ `github-check`, ngoài port): như `scanProject(…, { assignees: true, relations: true })` của poller (cùng biến,
   * phân trang, trang con Sub-issues) nhưng `operationName` `LabelScan` và thêm `labels(first: 20)`.
   */
  async scanProjectWithLabels(project: ProjectRef, options: Pick<ScanOptions, "statusField">): Promise<ProjectScanWithLabels> {
    const labels = new Map<string, ScanLabels>();
    const ownerField = project.ownerType === "org" ? "organization" : "user";
    const { assignees: _assignees, ...scan } = await this.scan(
      project,
      options.statusField,
      true,
      {
        operationName: "LabelScan",
        query: labelScanQuery(ownerField),
        onPage: () => {},
        onIssue: (nodeId, content) => labels.set(nodeId, readScanLabels(content)),
      },
      true,
    );
    return { ...scan, labels };
  }

  /** 110 (chỉ `github-check`, ngoài port): tra login bằng `user(login:)`; phân loại bằng `errorTypes`, không bằng `failureHint`. */
  async lookupUser(login: string): Promise<UserLookupResult> {
    try {
      const { data, partial, errorTypes, failureHint } = await runGhCli(this.config, { operationName: "UserLookup", query: USER_LOOKUP_QUERY, variables: { login } });
      const user = parse(userLookupData, data).user;
      if (user !== null) return { kind: "ok", login: user.login };
      // "Could not resolve to a User …" bị classifyGhFailure hiểu là project_not_found: chỉ tin errorTypes.
      if (errorTypes.length > 0 && errorTypes.every((t) => t === "NOT_FOUND")) return { kind: "not_found" };
      if (errorTypes.length === 0 && !partial) return { kind: "null" };
      // Lỗi thiếu `type` (errorTypes "?") không bao giờ được hiện thành project_not_found cho lần tra login (review 110).
      return { kind: "err", reason: failureHint === undefined || failureHint === "project_not_found" ? "process_failed" : failureHint };
    } catch (e) {
      if (e instanceof GitHubFailure) return { kind: "err", reason: e.reason };
      throw e;
    }
  }

  /**
   * 104 (ADR-0049 quyết định 5): port `findUser` bọc `lookupUser` của 110. `ok` → login GitHub trả về; `not_found` và `null`
   * (user null không kèm lỗi) → `null`; `err` → ném `GitHubFailure(reason)`. Đổi theo kết quả 110 trên GHES chỉ ở đây.
   */
  async findUser(login: string): Promise<{ login: string } | null> {
    const result = await this.lookupUser(login);
    switch (result.kind) {
      case "ok":
        return { login: result.login };
      case "not_found":
      case "null":
        return null;
      case "err":
        throw new GitHubFailure(result.reason);
    }
  }

  private async scan(
    project: ProjectRef,
    statusFieldName: string | null,
    withAssignees: boolean,
    extra?: ScanExtra,
    withRelations = false,
    withLabels = false,
  ): Promise<ProjectScanWithAssignees> {
    const ownerField = project.ownerType === "org" ? "organization" : "user";
    const query = extra?.query ?? scanQuery(ownerField, { withAssignees, withRelations, withLabels });
    /** 054a: cha còn trang con chưa đọc (cursor của trang kế), đọc sau khi quét xong mọi trang item. */
    const morePages: Array<{ nodeId: string; cursor: string; nodes: (ScanRelatedIssueRef | null)[] }> = [];
    const assignees = new Map<string, ScanAssignees>();
    const withStatus = statusFieldName !== null;
    const issues: ProjectIssueStamp[] = [];
    const seen = new Set<string>();
    const skipped = { pullRequest: 0, draftIssue: 0, inaccessible: 0 };
    let statusField: ProjectScan["statusField"] = "not_requested";
    let cursor: string | null = null;
    let title: string | null = null;
    let pages = 0;

    for (;;) {
      const { data, failureHint, partial } = await runGhCli(this.config, {
        operationName: extra?.operationName ?? "ScanProject",
        query,
        variables: { owner: project.owner, number: project.number, cursor, statusField: statusFieldName ?? "", withStatus },
      });
      const owner = parse(z.object({ [ownerField]: z.unknown() }), data)[ownerField];
      if (owner === null) throw new GitHubFailure(failureHint ?? "project_not_found");
      const projectData = parse(z.object({ projectV2: z.unknown() }), owner).projectV2;
      if (projectData === null) throw new GitHubFailure(failureHint ?? "project_not_found");
      const p = parse(scanProjectSchema, projectData);
      pages++;
      extra?.onPage(partial);
      if (pages === 1 && typeof p.title === "string") title = p.title;

      if (pages === 1 && withStatus) {
        if (p.field === undefined) throw new GitHubFailure("bad_output", "shape");
        statusField = p.field === null ? "missing" : p.field.__typename === "ProjectV2SingleSelectField" ? "found" : "not_single_select";
      }
      for (const item of p.items.nodes) {
        const type = item.content?.__typename;
        if (item.content === null) skipped.inaccessible++;
        else if (type === "PullRequest") skipped.pullRequest++;
        else if (type === "DraftIssue") skipped.draftIssue++;
        else if (type !== "Issue") skipped.inaccessible++;
        else {
          const c = parse(issueContent, item.content);
          if (seen.has(c.id)) continue;
          seen.add(c.id);
          extra?.onIssue(c.id, item.content);
          const sel = statusField === "found" && item.fieldValueByName?.__typename === "ProjectV2ItemFieldSingleSelectValue" ? singleSelect.safeParse(item.fieldValueByName) : undefined;
          let stampAssignees: ScanAssignees | null = null;
          if (withAssignees) {
            const a = parse(z.object({ assignees: scanAssignees }), item.content).assignees;
            stampAssignees = { logins: a.nodes.map((n) => n.login), total: a.totalCount };
            assignees.set(c.id, stampAssignees);
          }
          let relations: ScanRelations | null = null;
          if (withRelations) {
            const r = parse(scanRelationsSchema, item.content);
            const nodes = r.subIssues.nodes.map(toScanRelated);
            relations = { parent: toScanRelated(r.parent), subIssues: { total: r.subIssues.totalCount, nodes } };
            if (r.subIssues.pageInfo.hasNextPage) {
              if (r.subIssues.pageInfo.endCursor === null) throw new GitHubFailure("bad_output", "cursor");
              morePages.push({ nodeId: c.id, cursor: r.subIssues.pageInfo.endCursor, nodes });
            }
          }
          issues.push({
            nodeId: c.id,
            updatedAt: c.updatedAt,
            state: c.state,
            repo: c.repository.nameWithOwner,
            number: c.number,
            url: c.url,
            title: c.title,
            status: sel?.success ? { name: sel.data.name, optionId: sel.data.optionId } : null,
            assignees: stampAssignees,
            relations,
            ...(withLabels ? { labels: readScanLabels(item.content) } : {}),
          });
        }
      }
      if (!p.items.pageInfo.hasNextPage) break;
      if (p.items.pageInfo.endCursor === null || p.items.pageInfo.endCursor === cursor) throw new GitHubFailure("bad_output", "cursor");
      cursor = p.items.pageInfo.endCursor;
    }
    // 054a (D-2): cha có > 50 con: đọc tiếp tới hết, nối theo thứ tự GitHub. Lỗi ném `GitHubFailure` (chu kỳ FAIL, không ghi gì).
    let subIssuePages = 0;
    for (const pending of morePages) {
      let cursor: string | null = pending.cursor;
      while (cursor !== null) {
        const { data, partial, failureHint } = await runGhCli(this.config, { operationName: "SubIssuePage", query: SUB_ISSUE_PAGE_QUERY, variables: { id: pending.nodeId, cursor } });
        subIssuePages++;
        const node = parse(subIssuePageData, data).node;
        if (node === null) throw new GitHubFailure(partial ? (failureHint ?? "process_failed") : "bad_output", "shape");
        // Node con không đọc được: GitHub trả `null` kèm errors (partial) như trang quét: giữ `null`, không lỗi.
        pending.nodes.push(...node.subIssues.nodes.map(toScanRelated));
        const next = node.subIssues.pageInfo;
        if (!next.hasNextPage) break;
        if (next.endCursor === null || next.endCursor === cursor) throw new GitHubFailure("bad_output", "cursor");
        cursor = next.endCursor;
      }
    }
    return { title, issues, skipped, statusField, pages, subIssuePages, assignees };
  }

  /** 013b, ADR-0023. Một lần gọi: tên, field single select + option, số item, mẫu repo từ 100 item đầu. */
  async describeProject(project: ProjectRef): Promise<ProjectDescription> {
    const ownerField = project.ownerType === "org" ? "organization" : "user";
    const { data, failureHint } = await runGhCli(this.config, {
      operationName: "DescribeProject",
      query: describeQuery(ownerField),
      variables: { owner: project.owner, number: project.number },
    });
    const owner = parse(z.object({ [ownerField]: z.unknown() }), data)[ownerField];
    if (owner === null) throw new GitHubFailure(failureHint ?? "project_not_found");
    const projectData = parse(z.object({ projectV2: z.unknown() }), owner).projectV2;
    if (projectData === null) throw new GitHubFailure(failureHint ?? "project_not_found");
    const p = parse(describeProjectSchema, projectData);

    const singleSelectFields = p.fields.nodes.flatMap((n) => {
      if (n?.__typename !== "ProjectV2SingleSelectField") return [];
      const f = parse(selectFieldNode, n);
      return [{ name: f.name, options: f.options.map((o) => ({ name: o.name })) }];
    });
    const perRepo = new Map<string, number>();
    let inaccessible = 0;
    for (const item of p.items.nodes) {
      const type = item.content?.__typename;
      if (type === "Issue") {
        const repo = parse(z.object({ repository: z.object({ nameWithOwner: z.string() }) }), item.content).repository.nameWithOwner;
        perRepo.set(repo, (perRepo.get(repo) ?? 0) + 1);
      } else if (type !== "PullRequest" && type !== "DraftIssue") inaccessible++;
    }
    return {
      title: typeof p.title === "string" ? p.title : null,
      singleSelectFields,
      itemCount: p.items.totalCount,
      sample: {
        items: p.items.nodes.length,
        repos: [...perRepo].map(([repo, issues]) => ({ repo, issues })).sort((a, b) => b.issues - a.issues || a.repo.localeCompare(b.repo)),
        inaccessible,
      },
    };
  }

  async fetchIssueDetails(nodeIds: readonly string[]): Promise<IssueDetails> {
    return (await this.fetchIssueDetailsWithStats(nodeIds)).details;
  }

  /** Như `fetchIssueDetails` kèm số đếm của riêng lần gọi này (gọi song song không đếm lẫn nhau). */
  async fetchIssueDetailsWithStats(nodeIds: readonly string[]): Promise<{ details: IssueDetails; stats: DetailStats }> {
    const stats = { detailCalls: 0, commentPages: 0 };
    const ids = [...new Set(nodeIds)];
    const found = new Map<string, GitHubIssueSnapshot>();
    const missing: string[] = [];
    for (let i = 0; i < ids.length; i += this.detailBatch) {
      const batch = ids.slice(i, i + this.detailBatch);
      const nodes = await this.nodesOf("IssueDetails", DETAILS_QUERY, batch);
      stats.detailCalls++;
      for (const [index, raw] of nodes.entries()) {
        const id = batch[index]!;
        if (raw === null || raw["id"] === undefined) {
          missing.push(id); // null (đã xoá / không có quyền) hoặc node không phải Issue
          continue;
        }
        const snapshot = await this.toSnapshot(parse(issueNode, raw), stats);
        found.set(snapshot.nodeId, snapshot);
      }
    }
    return { details: { issues: ids.filter((id) => found.has(id)).map((id) => found.get(id)!), missing }, stats };
  }

  /** 230. Mỗi lần gọi tối đa `PAGE_SIZE` id (trần của `nodes(ids:)`). */
  async fetchIssueStates(nodeIds: readonly string[]): Promise<IssueStates> {
    const ids = [...new Set(nodeIds)];
    const issues: IssueState[] = [];
    const missing: string[] = [];
    for (let i = 0; i < ids.length; i += PAGE_SIZE) {
      const batch = ids.slice(i, i + PAGE_SIZE);
      for (const [index, raw] of (await this.nodesOf("IssueStates", STATES_QUERY, batch)).entries()) {
        if (raw === null || raw["id"] === undefined) {
          missing.push(batch[index]!);
          continue;
        }
        const { id, state, updatedAt } = parse(issueStateNode, raw);
        issues.push({ nodeId: id, state, updatedAt });
      }
    }
    return { issues, missing };
  }

  /** Một lần gọi `nodes(ids:)`, theo đúng thứ tự `ids`. */
  private async nodesOf(operationName: string, query: string, ids: readonly string[]): Promise<Array<Record<string, unknown> | null>> {
    const { data, failureHint } = await runGhCli(this.config, { operationName, query, variables: { ids } });
    // Lỗi một phần do token (thiếu scope / hết đăng nhập) làm mọi node null: báo lỗi thay vì coi cả lô là `missing`.
    if (failureHint === "scope_missing" || failureHint === "not_authenticated") throw new GitHubFailure(failureHint);
    const { nodes } = parse(detailsData, data);
    if (nodes.length !== ids.length) throw new GitHubFailure("bad_output", "shape");
    return nodes;
  }

  /** 011, ADR-0018. `null` khi repo hoặc issue không đọc được (không tồn tại, không quyền, số là PR). */
  async fetchIssueByNumber(ref: IssueRef): Promise<GitHubIssueSnapshot | null> {
    const [owner, name, ...rest] = ref.repo.split("/");
    if (!owner || !name || rest.length > 0 || !Number.isInteger(ref.number)) return null;
    const { data, failureHint, partial, errorTypes } = await runGhCli(this.config, {
      operationName: "IssueByNumber",
      query: ISSUE_BY_NUMBER_QUERY,
      variables: { owner, name, number: ref.number },
    });
    // Lỗi một phần do token: repository null kèm lỗi xác thực/scope không phải "không tìm thấy".
    if (failureHint === "scope_missing" || failureHint === "not_authenticated") throw new GitHubFailure(failureHint);
    const issue = parse(byNumberData, data).repository?.issue ?? null;
    if (issue === null) {
      // `null` chỉ khi GitHub nói "không có" (mọi lỗi là NOT_FOUND, hoặc không có lỗi). Lỗi khác (FORBIDDEN, rate limit…) là lỗi hệ thống.
      if (partial && (errorTypes.length === 0 || errorTypes.some((t) => t !== "NOT_FOUND"))) throw new GitHubFailure(failureHint ?? "process_failed");
      return null;
    }
    return this.toSnapshot(parse(issueNode, issue), { commentPages: 0 });
  }

  /** 009, ADR-0019. Một query `viewer { login projectsV2 }`: đăng nhập + scope `read:project` + Projects v2 trong một lần gọi. */
  async checkAccess(): Promise<{ login: string }> {
    const { data, partial, failureHint } = await runGhCli(
      { ...this.config, timeoutMs: Math.min(this.config.timeoutMs, CHECK_ACCESS_TIMEOUT_MS) },
      { operationName: "Viewer", query: VIEWER_QUERY, variables: {} },
    );
    // Có login nhưng `projectsV2` null kèm errors (thiếu scope…): không được coi là OK.
    if (partial) throw new GitHubFailure(failureHint ?? "process_failed");
    return { login: parse(viewerData, data).viewer.login };
  }

  private async toSnapshot(n: z.infer<typeof issueNode>, stats: { commentPages: number }): Promise<GitHubIssueSnapshot> {
    const comments = n.comments.nodes.map(toComment);
    let next = n.comments.pageInfo;
    while (next.hasNextPage) {
      if (next.endCursor === null) throw new GitHubFailure("bad_output", "cursor");
      const more = await this.commentPage(n.id, next.endCursor, stats);
      comments.push(...more.nodes.map(toComment));
      next = more.pageInfo;
    }
    return {
      nodeId: n.id,
      repo: n.repository.nameWithOwner,
      number: n.number,
      url: n.url,
      title: n.title,
      body: n.body,
      assignees: n.assignees.nodes.map((a) => a.login),
      updatedAt: n.updatedAt,
      comments: dedupeSorted(comments),
    };
  }

  private async commentPage(id: string, cursor: string, stats: { commentPages: number }) {
    const { data } = await runGhCli(this.config, { operationName: "IssueComments", query: COMMENTS_QUERY, variables: { id, cursor } });
    stats.commentPages++;
    const node = parse(commentsData, data).node;
    if (node === null) throw new GitHubFailure("bad_output", "shape");
    return node.comments;
  }
}

const toScanRelated = (n: z.infer<typeof scanRelatedNode> | null): ScanRelatedIssueRef | null =>
  n === null ? null : { nodeId: n.id, repo: n.repository.nameWithOwner, number: n.number, url: n.url, title: n.title, state: n.state };
const toRef = (n: z.infer<typeof relatedRef> | null): RelatedIssueRef | null => (n === null ? null : { nodeId: n.id, repo: n.repository.nameWithOwner, number: n.number });
const toList = (l: z.infer<typeof relationList>): RelationList => ({ total: l.totalCount, nodes: l.nodes.map(toRef) });

/** 053: đọc các field quan hệ được yêu cầu của một Issue trong lần quét `SubIssueScan`. */
function readRelations(content: Record<string, unknown>, want: ReadonlySet<RelationField>): IssueRelations {
  const r: { -readonly [K in keyof IssueRelations]: IssueRelations[K] } = {};
  if (want.has("parent")) r.parent = toRef(parse(z.object({ parent: relatedRef.nullable() }), content).parent);
  if (want.has("subIssues")) r.subIssues = toList(parse(z.object({ subIssues: relationList }), content).subIssues);
  if (want.has("subIssuesSummary")) r.subIssuesSummary = parse(z.object({ subIssuesSummary: z.object({ total: z.number().int(), completed: z.number().int() }).nullable() }), content).subIssuesSummary;
  if (want.has("trackedIssues")) r.trackedIssues = toList(parse(z.object({ trackedIssues: relationList }), content).trackedIssues);
  if (want.has("trackedInIssues")) r.trackedInTotal = parse(z.object({ trackedInIssues: z.object({ totalCount: z.number().int().nonnegative() }) }), content).trackedInIssues.totalCount;
  if (want.has("body")) r.body = parse(z.object({ body: z.string() }), content).body;
  return r;
}

function toComment(c: z.infer<typeof commentNode>): GitHubCommentSnapshot {
  return { nodeId: c.id, author: c.author?.login ?? null, body: c.body, createdAt: c.createdAt, updatedAt: c.updatedAt };
}

function dedupeSorted(list: GitHubCommentSnapshot[]): GitHubCommentSnapshot[] {
  const seen = new Set<string>();
  const unique = list.filter((c) => (seen.has(c.nodeId) ? false : (seen.add(c.nodeId), true)));
  return unique.map((c, i) => ({ c, i })).sort((a, b) => a.c.createdAt.localeCompare(b.c.createdAt) || a.i - b.i).map((x) => x.c);
}
