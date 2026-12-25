import { GitHubFailure, type GitHubGateway, type GitHubIssueSnapshot, type IssueDetails, type ProjectRef, type ScanOptions } from "../../shared/ports/github-gateway.port.ts";
import type { ProjectScanWithAssignees, ProjectScanWithLabels, ProjectScanWithRelations, RelationField, SubIssueSchema, UserLookupResult } from "../../contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import type { ConfigGhHost } from "../../../../shared/infrastructure/app-config.ts";
import { GH_HOST_UNSET_HINT, ghHostFromEnv } from "../../../../shared/infrastructure/gh-host.ts";
import { parseProjectUrl } from "../../contexts/tracking/domain/parse-project-url.ts";
import { countJapaneseChars } from "../translate-issue/issue-input.ts";
import {
  compareRelationScans,
  countNative,
  countTasklist,
  countTracked,
  formatCostLine,
  formatNativeLine,
  formatSchemaLine,
  formatSubProbeLine,
  formatSubProbeResult,
  formatTasklistLine,
  formatTrackedLine,
  hasField,
} from "./sub-issues.ts";

export const USAGE = `Cách dùng:
  pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên>] [--days <1-30>] [--max-details <1-200>] [--raw] [--relevance [--repeat <1-5>]]
  pnpm -s github-check --owner <user> --owner-type user --number <n> [--status-field <tên>] [--raw] --assign-probe
  pnpm -s github-check --owner <org|user> --number <n> [--owner-type user] [--status-field <tên>] [--days <1-30>] [--max-details <1-200>] [--raw] --labels [--repeat <1-5>]
  pnpm -s github-check --sub-issues <URL board> [--status-field <tên>] [--repeat <1-5>] [--raw]
  pnpm -s github-check --sub-issue-probe <URL project cá nhân> [--status-field <tên>] [--raw]

  Máy chủ GitHub: biến GH_HOST, không có thì khoá "ghHost" của config.json trong thư mục dữ liệu. Chỉ đọc: không ghi DB, không gọi Claude. Các dòng stdout chỉ có mã và số đếm.
  --raw          in thêm stderr gốc của gh ra stderr (có thể chứa hostname/owner; tự đọc, không gõ lại)
  --relevance    (110) thêm dòng ASSIGNEES (chi phí quét kèm assignees, số issue có assignee) và dòng LOGIN (tra login)
  --repeat <n>   số lần quét mỗi biến thể cho --relevance hoặc --labels (mặc định 3)
  --labels       (135a) thêm dòng LABELS: chi phí quét của poller khi thêm labels, số issue có label, số label khác nhau
  --assign-probe (110) bước tay trên project cá nhân: assign rồi bỏ assign chính bạn, đo Issue.updatedAt có đổi không
  --sub-issues <URL board>  (053) Sub-issues gốc / tracked issues / tasklist trong body: có không, đếm cha/con, chi phí quét
  --sub-issue-probe <URL project cá nhân>  (053) bước tay: thêm rồi bỏ một sub-issue, đo Issue.updatedAt của cha và con
  --repeat <n>   cũng dùng cho --sub-issues (mặc định 3)
`;

export interface Sink {
  write(chunk: string): void;
}

/** Gateway dùng cho github-check: lấy chi tiết kèm số đếm của chính lần gọi đó; 110: quét kèm assignees, tra login (ngoài port). */
export interface CheckGateway extends GitHubGateway {
  fetchIssueDetailsWithStats(nodeIds: readonly string[]): Promise<{ details: IssueDetails; stats: { detailCalls: number; commentPages: number } }>;
  scanProjectWithAssignees(project: ProjectRef, options: Pick<ScanOptions, "statusField">): Promise<ProjectScanWithAssignees>;
  lookupUser(login: string): Promise<UserLookupResult>;
  /** 053. */
  introspectSubIssueSchema(): Promise<SubIssueSchema>;
  scanProjectWithRelations(project: ProjectRef, options: { readonly statusField: string | null; readonly fields: readonly RelationField[] }): Promise<ProjectScanWithRelations>;
  /** 135a. */
  scanProjectWithLabels(project: ProjectRef, options: Pick<ScanOptions, "statusField">): Promise<ProjectScanWithLabels>;
}

export interface RunGithubCheckOptions {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  stdout: Sink;
  stderr: Sink;
  createGateway: (opts: { onStderr?: (text: string) => void; env?: Readonly<Record<string, string>> }) => CheckGateway;
  /** (181) Khoá `ghHost` của `config.json`, chỉ đọc khi không có `GH_HOST`. */
  configGhHost?: () => ConfigGhHost;
  now?: () => Date;
  /** 110 `--assign-probe`: chờ người dùng nhấn Enter; `false` khi stdin đã hết (EOF). Không đặt = coi như hết stdin. */
  waitForUser?: () => Promise<boolean>;
}

interface Args {
  project: ProjectRef;
  statusField: string;
  days: number;
  maxDetails: number;
  raw: boolean;
  relevance: boolean;
  repeat: number;
  assignProbe: boolean;
  /** 135a `--labels`. */
  labels: boolean;
  /** 053: URL board của `--sub-issues` / `--sub-issue-probe` (parse sau khi biết `GH_HOST`); khi đó `project` là chỗ trống. */
  subIssuesUrl: string | null;
  subProbeUrl: string | null;
}

function intIn(v: string | undefined, min: number, max: number): number | undefined {
  if (v === undefined || !/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return n >= min && n <= max ? n : undefined;
}

function parseArgv(argv: readonly string[]): Args | undefined {
  const args = argv.filter((a) => a !== "--");
  let owner: string | undefined;
  let number: number | undefined;
  let ownerType: "org" | "user" = "org";
  let statusField = "Status";
  let days = 7;
  let maxDetails = 50;
  let raw = false;
  let relevance = false;
  let repeat: number | undefined;
  let assignProbe = false;
  let labels = false;
  let subIssuesUrl: string | null = null;
  let subProbeUrl: string | null = null;
  const given = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    given.add(a);
    if (a === "--raw" || a === "--relevance" || a === "--assign-probe" || a === "--labels") {
      if (a === "--raw") raw = true;
      else if (a === "--relevance") relevance = true;
      else if (a === "--labels") labels = true;
      else assignProbe = true;
      continue;
    }
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) return undefined;
    i++;
    if (a === "--owner") owner = v;
    else if (a === "--number") {
      number = intIn(v, 1, Number.MAX_SAFE_INTEGER);
      if (number === undefined) return undefined;
    } else if (a === "--owner-type") {
      if (v !== "user" && v !== "org") return undefined;
      ownerType = v;
    } else if (a === "--status-field") {
      if (v === "") return undefined;
      statusField = v;
    } else if (a === "--days") {
      const d = intIn(v, 1, 30);
      if (d === undefined) return undefined;
      days = d;
    } else if (a === "--max-details") {
      const m = intIn(v, 1, 200);
      if (m === undefined) return undefined;
      maxDetails = m;
    } else if (a === "--repeat") {
      repeat = intIn(v, 1, 5);
      if (repeat === undefined) return undefined;
    } else if (a === "--sub-issues") subIssuesUrl = v;
    else if (a === "--sub-issue-probe") subProbeUrl = v;
    else return undefined;
  }
  if (subIssuesUrl !== null || subProbeUrl !== null) {
    // 053: URL thay cho --owner/--number; không đi cùng cờ của lệnh khác.
    const conflicts = ["--owner", "--number", "--owner-type", "--days", "--max-details", "--relevance", "--assign-probe", "--labels"];
    if (conflicts.some((f) => given.has(f)) || (subIssuesUrl !== null && subProbeUrl !== null)) return undefined;
    if (repeat !== undefined && subIssuesUrl === null) return undefined;
    const placeholder: ProjectRef = { owner: "", ownerType: "org", number: 0 };
    return { project: placeholder, statusField, days, maxDetails, raw, relevance: false, repeat: repeat ?? 3, assignProbe: false, labels: false, subIssuesUrl, subProbeUrl };
  }
  if (owner === undefined || owner === "" || number === undefined) return undefined;
  if (relevance && assignProbe) return undefined;
  // 135a: --labels là một phép đo riêng, không đi cùng --relevance hay --assign-probe.
  if (labels && (relevance || assignProbe)) return undefined;
  if (repeat !== undefined && !relevance && !labels) return undefined;
  return { project: { owner, ownerType, number }, statusField, days, maxDetails, raw, relevance, repeat: repeat ?? 3, assignProbe, labels, subIssuesUrl: null, subProbeUrl: null };
}

export interface CheckFields {
  items: number;
  issues: number;
  skipped: { pullRequest: number; draftIssue: number; inaccessible: number };
  closed: number;
  statusField: string;
  statusSet: number;
  statusOptions: number;
  pages: number;
  scanMs: number;
  recent: number;
  details: number;
  missing: number;
  detailCalls: number;
  comments: number;
  maxComments: number;
  commentPages: number;
  jaChars: number;
  newerComment: number;
  editedComment: number;
  detailMs: number;
}

/** Dòng trạng thái: chỉ mã và số đếm. `host` luôn là tên biến, không bao giờ là giá trị. */
export function formatStatusLine(f: CheckFields): string {
  const s = f.skipped;
  return [
    "github-check OK host=GH_HOST",
    `items=${f.items}`,
    `issues=${f.issues}`,
    `skipped=pr:${s.pullRequest},draft:${s.draftIssue},noaccess:${s.inaccessible}`,
    `closed=${f.closed}`,
    `statusField=${f.statusField}`,
    `statusSet=${f.statusSet}`,
    `statusOptions=${f.statusOptions}`,
    `pages=${f.pages}`,
    `scanMs=${f.scanMs}`,
    `recent=${f.recent}`,
    `details=${f.details}`,
    `missing=${f.missing}`,
    `detailCalls=${f.detailCalls}`,
    `comments=${f.comments}`,
    `maxComments=${f.maxComments}`,
    `commentPages=${f.commentPages}`,
    `jaChars=${f.jaChars}`,
    `newerComment=${f.newerComment}`,
    `editedComment=${f.editedComment}`,
    `detailMs=${f.detailMs}`,
  ].join(" ");
}

/** Số đo trên các snapshot (hàm thuần). */
export function measureDetails(issues: readonly GitHubIssueSnapshot[]) {
  let comments = 0;
  let maxComments = 0;
  let jaChars = 0;
  let newerComment = 0;
  let editedComment = 0;
  for (const i of issues) {
    comments += i.comments.length;
    maxComments = Math.max(maxComments, i.comments.length);
    jaChars += countJapaneseChars(i.title) + countJapaneseChars(i.body);
    for (const c of i.comments) jaChars += countJapaneseChars(c.body);
    const t = Date.parse(i.updatedAt);
    if (i.comments.some((c) => Date.parse(c.createdAt) > t)) newerComment++;
    if (i.comments.some((c) => Date.parse(c.updatedAt) > t)) editedComment++;
  }
  return { comments, maxComments, jaChars, newerComment, editedComment };
}

// ---- 110: dòng ASSIGNEES, LOGIN, PROBE (hàm thuần; chỉ mã và số, không bao giờ login/owner/nodeId) ----

/** Trung vị (số nguyên ms); số phần tử chẵn lấy trung bình hai phần tử giữa, làm tròn. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

/** `scanMsAssignees / scanMs`, 2 chữ số thập phân; `-` khi `scanMs` = 0. */
export function formatRatio(scanMs: number, scanMsAssignees: number): string {
  return scanMs === 0 ? "-" : (scanMsAssignees / scanMs).toFixed(2);
}

export interface AssigneeCounts {
  issues: number;
  assigned: number;
  openAssigned: number;
  openAssignedOld: number;
  /** `null` khi không biết login của `gh` (in `-`). */
  mineOpen: number | null;
  maxAssignees: number;
  over20: number;
}

/** Đếm trên một lần quét có assignees. `since`: mốc ms của `--days`; `selfLogin` so không phân biệt hoa thường. */
export function countAssignees(scan: Pick<ProjectScanWithAssignees, "issues" | "assignees">, opts: { since: number; selfLogin: string | null }): AssigneeCounts {
  const self = opts.selfLogin?.toLowerCase() ?? null;
  const c: AssigneeCounts = { issues: scan.issues.length, assigned: 0, openAssigned: 0, openAssignedOld: 0, mineOpen: self === null ? null : 0, maxAssignees: 0, over20: 0 };
  for (const i of scan.issues) {
    const a = scan.assignees.get(i.nodeId) ?? { logins: [], total: 0 };
    c.maxAssignees = Math.max(c.maxAssignees, a.total);
    if (a.total > 20) c.over20++;
    if (a.total === 0) continue;
    c.assigned++;
    if (i.state !== "OPEN") continue;
    c.openAssigned++;
    if (Date.parse(i.updatedAt) < opts.since) c.openAssignedOld++;
    if (self !== null && c.mineOpen !== null && a.logins.some((l) => l.toLowerCase() === self)) c.mineOpen++;
  }
  return c;
}

export interface AssigneesFields extends AssigneeCounts {
  runs: number;
  scanMs: number;
  scanMsAssignees: number;
  pages: number;
  pagesAssignees: number;
}

export function formatAssigneesLine(f: AssigneesFields): string {
  return [
    "github-check ASSIGNEES OK",
    `runs=${f.runs}`,
    `scanMs=${f.scanMs}`,
    `scanMsAssignees=${f.scanMsAssignees}`,
    `ratio=${formatRatio(f.scanMs, f.scanMsAssignees)}`,
    `pages=${f.pages}`,
    `pagesAssignees=${f.pagesAssignees}`,
    `issues=${f.issues}`,
    `assigned=${f.assigned}`,
    `openAssigned=${f.openAssigned}`,
    `openAssignedOld=${f.openAssignedOld}`,
    `mineOpen=${f.mineOpen ?? "-"}`,
    `maxAssignees=${f.maxAssignees}`,
    `over20=${f.over20}`,
  ].join(" ");
}

/** Mã của một lần tra login: `OK` | `NOT_FOUND` | `NULL` | `ERR:<reason>`. */
export function lookupCode(r: UserLookupResult): string {
  switch (r.kind) {
    case "ok":
      return "OK";
    case "not_found":
      return "NOT_FOUND";
    case "null":
      return "NULL";
    case "err":
      return `ERR:${r.reason}`;
  }
}

export interface LoginFields {
  self: UserLookupResult;
  /** `null` khi viết hoa không đổi chuỗi (in `SKIP`). */
  selfUpper: UserLookupResult | null;
  /** Login của `gh` (chỉ để so, không in). */
  selfLogin: string;
  missing: UserLookupResult;
  ownerAsUser: UserLookupResult;
}

export function formatLoginLine(f: LoginFields): string {
  const upper = f.selfUpper === null ? "SKIP" : lookupCode(f.selfUpper);
  const canonical = f.selfUpper?.kind === "ok" ? (f.selfUpper.login === f.selfLogin ? "yes" : "no") : "-";
  return `github-check LOGIN OK self=${lookupCode(f.self)} selfUpper=${upper} selfUpperCanonical=${canonical} missing=${lookupCode(f.missing)} ownerAsUser=${lookupCode(f.ownerAsUser)}`;
}

export interface ScanComparison {
  issues: number;
  open: number;
  assigneeChanged: number;
  bumped: number;
  notBumped: number;
  bumpedOther: number;
}

const assigneeKey = (a: { logins: readonly string[]; total: number } | undefined): string => (a ? `${a.total}:${[...a.logins].sort().join("\n")}` : "0:");

/** So hai lần quét có assignees theo nodeId (issue chỉ có ở một lần quét không tính). */
export function compareScans(before: Pick<ProjectScanWithAssignees, "issues" | "assignees">, after: Pick<ProjectScanWithAssignees, "issues" | "assignees">): ScanComparison {
  const prev = new Map(before.issues.map((i) => [i.nodeId, i] as const));
  const c: ScanComparison = { issues: after.issues.length, open: after.issues.filter((i) => i.state === "OPEN").length, assigneeChanged: 0, bumped: 0, notBumped: 0, bumpedOther: 0 };
  for (const i of after.issues) {
    const p = prev.get(i.nodeId);
    if (!p) continue;
    const changed = assigneeKey(before.assignees.get(i.nodeId)) !== assigneeKey(after.assignees.get(i.nodeId));
    const newer = Date.parse(i.updatedAt) > Date.parse(p.updatedAt);
    if (changed) {
      c.assigneeChanged++;
      if (newer) c.bumped++;
      else c.notBumped++;
    } else if (newer) c.bumpedOther++;
  }
  return c;
}

export type ProbeOutcome = "bumped" | "not_bumped" | "mixed" | "no_change";

export function probeResult(c: Pick<ScanComparison, "assigneeChanged" | "bumped" | "notBumped">): ProbeOutcome {
  if (c.assigneeChanged === 0) return "no_change";
  if (c.bumped > 0 && c.notBumped > 0) return "mixed";
  return c.notBumped === 0 ? "bumped" : "not_bumped";
}

export function formatProbeLine(step: "assign" | "unassign", c: ScanComparison): string {
  return `github-check PROBE step=${step} issues=${c.issues} open=${c.open} assigneeChanged=${c.assigneeChanged} bumped=${c.bumped} notBumped=${c.notBumped} bumpedOther=${c.bumpedOther}`;
}

export function formatProbeResult(assign: ProbeOutcome, unassign: ProbeOutcome): string {
  return `github-check PROBE RESULT assign=${assign} unassign=${unassign}`;
}

// ---- 135a: dòng LABELS (hàm thuần; chỉ số đếm, không bao giờ tên label) ----

export interface LabelCounts {
  issues: number;
  labeled: number;
  openLabeled: number;
  maxLabels: number;
  over20: number;
  distinctLabels: number;
}

/** Đếm trên một lần quét có label. `distinctLabels` so đúng chuỗi, trên các tên GitHub trả (tối đa 20 mỗi issue). */
export function countLabels(scan: Pick<ProjectScanWithLabels, "issues" | "labels">): LabelCounts {
  const c: LabelCounts = { issues: scan.issues.length, labeled: 0, openLabeled: 0, maxLabels: 0, over20: 0, distinctLabels: 0 };
  const names = new Set<string>();
  for (const i of scan.issues) {
    const l = scan.labels.get(i.nodeId) ?? { names: [], total: 0 };
    for (const n of l.names) names.add(n);
    c.maxLabels = Math.max(c.maxLabels, l.total);
    if (l.total > 20) c.over20++;
    if (l.total === 0) continue;
    c.labeled++;
    if (i.state === "OPEN") c.openLabeled++;
  }
  c.distinctLabels = names.size;
  return c;
}

export interface LabelsFields extends LabelCounts {
  runs: number;
  scanMs: number;
  scanMsLabels: number;
  pages: number;
  pagesLabels: number;
}

export function formatLabelsLine(f: LabelsFields): string {
  return [
    "github-check LABELS OK",
    `runs=${f.runs}`,
    `scanMs=${f.scanMs}`,
    `scanMsLabels=${f.scanMsLabels}`,
    `ratio=${formatRatio(f.scanMs, f.scanMsLabels)}`,
    `pages=${f.pages}`,
    `pagesLabels=${f.pagesLabels}`,
    `issues=${f.issues}`,
    `labeled=${f.labeled}`,
    `openLabeled=${f.openLabeled}`,
    `maxLabels=${f.maxLabels}`,
    `over20=${f.over20}`,
    `distinctLabels=${f.distinctLabels}`,
  ].join(" ");
}

/** Điều phối `github-check` (005a). Trả exit code; không đụng `process`. Mã lỗi là tên cố định, không bao giờ là dữ liệu. */
export async function runGithubCheck(options: RunGithubCheckOptions): Promise<number> {
  const { stdout, stderr } = options;
  const fail = (exit: number, code: string): number => {
    stdout.write(`github-check FAIL ${code}\n`);
    return exit;
  };
  const args = parseArgv(options.argv);
  if (!args) {
    stderr.write(USAGE);
    return fail(2, "usage");
  }
  if (args.assignProbe && args.project.ownerType !== "user") return fail(2, "probe_needs_user_project");
  let host = ghHostFromEnv(options.env["GH_HOST"]);
  let ghEnv: { GH_HOST: string } | undefined;
  if (!host) {
    const fromConfig = options.configGhHost?.() ?? { kind: "absent" };
    if (fromConfig.kind === "invalid") return fail(2, "config_invalid field=ghHost");
    if (fromConfig.kind === "absent") {
      stderr.write(GH_HOST_UNSET_HINT + "\n");
      return fail(2, "gh_host_unset");
    }
    host = fromConfig.host;
    ghEnv = { GH_HOST: host };
  }
  const url = args.subIssuesUrl ?? args.subProbeUrl;
  if (url !== null) {
    const parsed = parseProjectUrl(url, host);
    if (!parsed.ok) return fail(2, `project_url:${parsed.reason}`);
    if (args.subProbeUrl !== null && parsed.ref.ownerType !== "user") return fail(2, "probe_needs_user_project");
    args.project = parsed.ref;
  }

  const gateway = options.createGateway({
    ...(args.raw ? { onStderr: (t: string) => void stderr.write(t.endsWith("\n") ? t : t + "\n") } : {}),
    ...(ghEnv ? { env: ghEnv } : {}),
  });
  const now = (options.now ?? (() => new Date()))();
  if (args.assignProbe) return runAssignProbe(gateway, args, options);
  if (args.subIssuesUrl !== null) return runSubIssues(gateway, args, host, stdout);
  if (args.subProbeUrl !== null) return runSubIssueProbe(gateway, args, options);
  try {
    const t0 = performance.now();
    const scan = await gateway.scanProject(args.project, { statusField: args.statusField, assignees: false, relations: false });
    const scanMs = Math.round(performance.now() - t0);

    const since = now.getTime() - args.days * 86_400_000;
    const recent = scan.issues.filter((i) => Date.parse(i.updatedAt) >= since).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const chosen = recent.slice(0, args.maxDetails).map((i) => i.nodeId);

    const t1 = performance.now();
    const { details, stats } = await gateway.fetchIssueDetailsWithStats(chosen);
    const detailMs = Math.round(performance.now() - t1);

    const m = measureDetails(details.issues);
    const fields: CheckFields = {
      items: scan.issues.length + scan.skipped.pullRequest + scan.skipped.draftIssue + scan.skipped.inaccessible,
      issues: scan.issues.length,
      skipped: scan.skipped,
      closed: scan.issues.filter((i) => i.state === "CLOSED").length,
      statusField: scan.statusField,
      statusSet: scan.issues.filter((i) => i.status !== null).length,
      statusOptions: new Set(scan.issues.flatMap((i) => (i.status ? [i.status.optionId] : []))).size,
      pages: scan.pages,
      scanMs,
      recent: recent.length,
      details: details.issues.length,
      missing: details.missing.length,
      detailCalls: stats.detailCalls,
      commentPages: stats.commentPages,
      detailMs,
      ...m,
    };
    stdout.write(formatStatusLine(fields) + "\n");
  } catch (e) {
    return fail(1, failureCode(e));
  }
  if (args.labels) return runLabels(gateway, args, stdout);
  if (!args.relevance) return 0;
  return runRelevance(gateway, args, now, stdout);
}

const failureCode = (e: unknown): string => (e instanceof GitHubFailure ? `github:${e.reason}` : "internal");

/** Login thử chắc chắn không tồn tại (hằng trong code, không phải dữ liệu công ty). */
export const MISSING_LOGIN = "bridge-tools-no-such-user-7f3a9c";

/**
 * 110 `--relevance`: dòng ASSIGNEES (A2, A4) rồi dòng LOGIN (A3). Mỗi dòng độc lập; có dòng FAIL thì exit 1.
 * Login (của gh, của assignee) chỉ ở trong bộ nhớ, không bao giờ in.
 */
async function runRelevance(gateway: CheckGateway, args: Args, now: Date, stdout: Sink): Promise<number> {
  let failed = false;
  let selfLogin: string | null = null;
  let accessFailure: unknown;
  try {
    selfLogin = (await gateway.checkAccess()).login;
  } catch (e) {
    accessFailure = e;
  }

  try {
    const scanOpts = { statusField: args.statusField, assignees: false, relations: false };
    const plain: number[] = [];
    const withA: number[] = [];
    let pages = 0;
    let last: ProjectScanWithAssignees | undefined;
    // Xen kẽ thường / có assignees để giảm lệch do mạng hay máy ấm dần.
    for (let k = 0; k < args.repeat; k++) {
      const t0 = performance.now();
      pages = (await gateway.scanProject(args.project, scanOpts)).pages;
      plain.push(performance.now() - t0);
      const t1 = performance.now();
      last = await gateway.scanProjectWithAssignees(args.project, scanOpts);
      withA.push(performance.now() - t1);
    }
    const counts = countAssignees(last!, { since: now.getTime() - args.days * 86_400_000, selfLogin });
    stdout.write(formatAssigneesLine({ runs: args.repeat, scanMs: Math.round(median(plain)), scanMsAssignees: Math.round(median(withA)), pages, pagesAssignees: last!.pages, ...counts }) + "\n");
  } catch (e) {
    failed = true;
    stdout.write(`github-check ASSIGNEES FAIL ${failureCode(e)}\n`);
  }

  if (selfLogin === null) {
    stdout.write(`github-check LOGIN FAIL ${failureCode(accessFailure)}\n`);
    return 1;
  }
  try {
    const upper = selfLogin.toUpperCase();
    const self = await gateway.lookupUser(selfLogin);
    const selfUpper = upper === selfLogin ? null : await gateway.lookupUser(upper);
    const missing = await gateway.lookupUser(MISSING_LOGIN);
    const ownerAsUser = await gateway.lookupUser(args.project.owner);
    stdout.write(formatLoginLine({ self, selfUpper, selfLogin, missing, ownerAsUser }) + "\n");
  } catch (e) {
    failed = true;
    stdout.write(`github-check LOGIN FAIL ${failureCode(e)}\n`);
  }
  return failed ? 1 : 0;
}

/**
 * 135a `--labels`: xen kẽ query quét của poller (`assignees` + quan hệ, như `poll-cycle.ts`) và query đó cộng `labels`,
 * `--repeat` lần mỗi loại; một dòng LABELS. Lỗi → `LABELS FAIL`, exit 1. Tên label chỉ ở trong bộ nhớ, không bao giờ in.
 */
async function runLabels(gateway: CheckGateway, args: Args, stdout: Sink): Promise<number> {
  try {
    const pollerOpts = { statusField: args.statusField, assignees: true, relations: true };
    const plain: number[] = [];
    const withL: number[] = [];
    let pages = 0;
    let last: ProjectScanWithLabels | undefined;
    for (let k = 0; k < args.repeat; k++) {
      const t0 = performance.now();
      pages = (await gateway.scanProject(args.project, pollerOpts)).pages;
      plain.push(performance.now() - t0);
      const t1 = performance.now();
      last = await gateway.scanProjectWithLabels(args.project, { statusField: args.statusField });
      withL.push(performance.now() - t1);
    }
    const counts = countLabels(last!);
    stdout.write(formatLabelsLine({ runs: args.repeat, scanMs: Math.round(median(plain)), scanMsLabels: Math.round(median(withL)), pages, pagesLabels: last!.pages, ...counts }) + "\n");
    return 0;
  } catch (e) {
    stdout.write(`github-check LABELS FAIL ${failureCode(e)}\n`);
    return 1;
  }
}

/** Như `runGithubCheck` nhưng lỗi bất ngờ ngoài tầm (vd. lỗi ghi stdout) vẫn ra mã `internal`. */
export async function runGithubCheckSafely(options: RunGithubCheckOptions): Promise<number> {
  try {
    return await runGithubCheck(options);
  } catch {
    options.stdout.write("github-check FAIL internal\n");
    return 1;
  }
}

export const PROBE_STEP_1 = "Bước 1/2: trên web GHES, assign CHÍNH BẠN vào MỘT issue đang mở trên board này (cột Assignees của trang issue), rồi nhấn Enter.\n";
export const PROBE_STEP_2 = "Bước 2/2: bỏ assign vừa làm ở bước 1, rồi nhấn Enter.\n";

/**
 * 110 `--assign-probe` (A1): ba lần quét có assignees (trước bước 1, sau mỗi lần Enter), so theo nodeId.
 * Hướng dẫn ra stderr (không chứa dữ liệu); stdout chỉ các dòng PROBE.
 */
async function runAssignProbe(gateway: CheckGateway, args: Args, options: RunGithubCheckOptions): Promise<number> {
  const { stdout, stderr } = options;
  const wait = options.waitForUser ?? (() => Promise.resolve(false));
  const scanOpts = { statusField: args.statusField };
  try {
    const before = await gateway.scanProjectWithAssignees(args.project, scanOpts);
    stderr.write(PROBE_STEP_1);
    if (!(await wait())) return noInput(stdout);
    const mid = await gateway.scanProjectWithAssignees(args.project, scanOpts);
    const assign = compareScans(before, mid);
    stdout.write(formatProbeLine("assign", assign) + "\n");
    stderr.write(PROBE_STEP_2);
    if (!(await wait())) return noInput(stdout);
    const after = await gateway.scanProjectWithAssignees(args.project, scanOpts);
    const unassign = compareScans(mid, after);
    stdout.write(formatProbeLine("unassign", unassign) + "\n");
    stdout.write(formatProbeResult(probeResult(assign), probeResult(unassign)) + "\n");
    return 0;
  } catch (e) {
    stdout.write(`github-check FAIL ${failureCode(e)}\n`);
    return 1;
  }
}

function noInput(stdout: Sink): number {
  stdout.write("github-check PROBE FAIL no_input\n");
  return 2;
}

// ---- 053: --sub-issues, --sub-issue-probe ----

/**
 * 053 `--sub-issues`: introspection → NATIVE → TRACKED → TASKLIST → COST. Field thiếu = `ERR:field_missing` (dữ liệu, exit 0);
 * lỗi `gh` ở một dòng = `FAIL github:<reason>`, dòng sau vẫn chạy, exit 1. Introspection lỗi = một dòng FAIL.
 */
async function runSubIssues(gateway: CheckGateway, args: Args, host: string, stdout: Sink): Promise<number> {
  let schema: SubIssueSchema;
  try {
    schema = await gateway.introspectSubIssueSchema();
  } catch (e) {
    stdout.write(`github-check FAIL ${failureCode(e)}\n`);
    return 1;
  }
  stdout.write(formatSchemaLine(schema) + "\n");
  const f = schema.issueFields;
  const nativeFields: RelationField[] = (["parent", "subIssues", "subIssuesSummary"] as const).filter((x) => hasField(f, x));
  const trackedFields: RelationField[] = (["trackedIssues", "trackedInIssues"] as const).filter((x) => hasField(f, x));
  const scanOpts = (fields: RelationField[]) => ({ statusField: args.statusField, fields });
  let failed = false;
  const line = (name: string, e: unknown) => {
    failed = true;
    stdout.write(`github-check SUBISSUES ${name} FAIL ${failureCode(e)}\n`);
  };

  let native: ProjectScanWithRelations | null = null;
  if (!hasField(f, "subIssues")) stdout.write("github-check SUBISSUES NATIVE ERR:field_missing\n");
  else {
    try {
      native = await gateway.scanProjectWithRelations(args.project, scanOpts(nativeFields));
      stdout.write(formatNativeLine(countNative(native, { parent: hasField(f, "parent"), summary: hasField(f, "subIssuesSummary") })) + "\n");
    } catch (e) {
      line("NATIVE", e);
    }
  }

  let trackedOk = false;
  if (!hasField(f, "trackedIssues")) stdout.write("github-check SUBISSUES TRACKED ERR:field_missing\n");
  else {
    try {
      const tracked = await gateway.scanProjectWithRelations(args.project, scanOpts(trackedFields));
      trackedOk = true;
      stdout.write(formatTrackedLine(countTracked(tracked, { trackedIn: hasField(f, "trackedInIssues") })) + "\n");
    } catch (e) {
      line("TRACKED", e);
    }
  }

  try {
    const t0 = performance.now();
    const bodyScan = await gateway.scanProjectWithRelations(args.project, scanOpts(["body"]));
    const bodyMs = Math.round(performance.now() - t0);
    stdout.write(formatTasklistLine(countTasklist(bodyScan, host, native), bodyMs, bodyScan.pages) + "\n");
  } catch (e) {
    line("TASKLIST", e);
  }

  const rel = native !== null ? "native" : trackedOk ? "tracked" : null;
  if (rel === null) stdout.write("github-check SUBISSUES COST SKIP no_graph_source\n");
  else {
    try {
      const relFields = rel === "native" ? nativeFields : trackedFields;
      const plain: number[] = [];
      const withRel: number[] = [];
      let pages = 0;
      let pagesRel = 0;
      // Xen kẽ quét không quan hệ (query `scanProject(…, assignees true, relations false)`, tức query của poller trước 054a) / quét kèm quan hệ của spike 053.
      for (let k = 0; k < args.repeat; k++) {
        const t0 = performance.now();
        pages = (await gateway.scanProject(args.project, { statusField: args.statusField, assignees: true, relations: false })).pages;
        plain.push(performance.now() - t0);
        const t1 = performance.now();
        pagesRel = (await gateway.scanProjectWithRelations(args.project, scanOpts(relFields))).pages;
        withRel.push(performance.now() - t1);
      }
      const scanMs = Math.round(median(plain));
      const scanMsRel = Math.round(median(withRel));
      stdout.write(formatCostLine({ rel, runs: args.repeat, scanMs, scanMsRel, ratio: formatRatio(scanMs, scanMsRel), pages, pagesRel }) + "\n");
    } catch (e) {
      line("COST", e);
    }
  }
  return failed ? 1 : 0;
}

export const SUBPROBE_STEP_1 = "Bước 1/2: trên web GHES, mở MỘT issue đang mở của bạn trên project này và thêm MỘT issue khác (cũng trên project này) làm sub-issue của nó, rồi nhấn Enter.\n";
export const SUBPROBE_STEP_2 = "Bước 2/2: bỏ sub-issue vừa thêm ở bước 1 (issue con vẫn giữ, chỉ gỡ quan hệ), rồi nhấn Enter.\n";

/** 053 `--sub-issue-probe`: introspection, rồi ba lần quét kèm `parent` + `subIssues` (trước bước 1, sau mỗi Enter). */
async function runSubIssueProbe(gateway: CheckGateway, args: Args, options: RunGithubCheckOptions): Promise<number> {
  const { stdout, stderr } = options;
  const wait = options.waitForUser ?? (() => Promise.resolve(false));
  try {
    const schema = await gateway.introspectSubIssueSchema();
    if (!hasField(schema.issueFields, "subIssues") || !hasField(schema.issueFields, "parent")) {
      stdout.write("github-check SUBPROBE SKIP native=ERR:field_missing\n");
      return 0;
    }
    const scan = () => gateway.scanProjectWithRelations(args.project, { statusField: args.statusField, fields: ["parent", "subIssues"] });
    const before = await scan();
    stderr.write(SUBPROBE_STEP_1);
    if (!(await wait())) return subProbeNoInput(stdout);
    const mid = await scan();
    const add = compareRelationScans(before, mid);
    stdout.write(formatSubProbeLine("add", add) + "\n");
    stderr.write(SUBPROBE_STEP_2);
    if (!(await wait())) return subProbeNoInput(stdout);
    const after = await scan();
    const remove = compareRelationScans(mid, after);
    stdout.write(formatSubProbeLine("remove", remove) + "\n");
    stdout.write(formatSubProbeResult(add, remove) + "\n");
    return 0;
  } catch (e) {
    stdout.write(`github-check FAIL ${failureCode(e)}\n`);
    return 1;
  }
}

function subProbeNoInput(stdout: Sink): number {
  stdout.write("github-check SUBPROBE FAIL no_input\n");
  return 2;
}
