import type { IssueRelations, ProjectScanWithRelations, RelationList, SubIssueSchema } from "../../contexts/tracking/infrastructure/gh-cli/gh-cli-gateway.ts";
import { parseIssueUrl } from "../../contexts/tracking/domain/parse-issue-url.ts";

// 053: hàm thuần cho `github-check --sub-issues` / `--sub-issue-probe`. Chỉ trả mã và số đếm; title, body, repo, số issue,
// nodeId chỉ dùng để so trong bộ nhớ, không bao giờ vào dòng in ra.

type Scan = Pick<ProjectScanWithRelations, "issues" | "relations" | "errorPages">;

/** `yes` | `deprecated` | `no` cho một field trong introspection. */
export function fieldState(fields: SubIssueSchema["issueFields"], name: string): "yes" | "deprecated" | "no" {
  const deprecated = fields.get(name);
  return deprecated === undefined ? "no" : deprecated ? "deprecated" : "yes";
}

export const hasField = (fields: SubIssueSchema["issueFields"], name: string): boolean => fields.has(name);

export function formatSchemaLine(s: SubIssueSchema): string {
  const f = (n: string) => `${n}=${fieldState(s.issueFields, n)}`;
  return [
    "github-check SUBISSUES SCHEMA",
    f("subIssues"),
    f("parent"),
    f("subIssuesSummary"),
    f("trackedIssues"),
    f("trackedInIssues"),
    `addSubIssue=${fieldState(s.mutationFields, "addSubIssue")}`,
  ].join(" ");
}

const key = (repo: string, number: number): string => `${repo.toLowerCase()}#${number}`;
const dash = (n: number | null): string => (n === null ? "-" : String(n));

interface ListCounts {
  issues: number;
  parents: number;
  total: number;
  listed: number;
  onBoard: number;
  offBoard: number;
  noAccess: number;
  otherRepo: number;
  max: number;
  truncated: number;
  errPages: number;
}

function countList(scan: Scan, pick: (r: IssueRelations) => RelationList | undefined): ListCounts {
  const board = new Set(scan.issues.map((i) => i.nodeId));
  const c: ListCounts = { issues: scan.issues.length, parents: 0, total: 0, listed: 0, onBoard: 0, offBoard: 0, noAccess: 0, otherRepo: 0, max: 0, truncated: 0, errPages: scan.errorPages };
  for (const i of scan.issues) {
    const list = pick(scan.relations.get(i.nodeId) ?? {});
    if (!list || list.total === 0) continue;
    c.parents++;
    c.total += list.total;
    c.max = Math.max(c.max, list.total);
    c.listed += list.nodes.length;
    if (list.total > list.nodes.length) c.truncated++;
    for (const n of list.nodes) {
      if (n === null) {
        c.noAccess++;
        continue;
      }
      if (board.has(n.nodeId)) c.onBoard++;
      else c.offBoard++;
      if (n.repo.toLowerCase() !== i.repo.toLowerCase()) c.otherRepo++;
    }
  }
  return c;
}

export interface NativeCounts extends ListCounts {
  /** `null` khi GHES không có field tương ứng (in `-`). */
  withParent: number | null;
  parentOffBoard: number | null;
  nested: number | null;
  summaryMismatch: number | null;
}

/** Đếm Sub-issues gốc trên lần quét có `subIssues` (+ `parent`, `subIssuesSummary` nếu `has` cho biết có). */
export function countNative(scan: Scan, has: { parent: boolean; summary: boolean }): NativeCounts {
  const c = countList(scan, (r) => r.subIssues);
  const board = new Set(scan.issues.map((i) => i.nodeId));
  let withParent = 0;
  let parentOffBoard = 0;
  let nested = 0;
  let summaryMismatch = 0;
  for (const i of scan.issues) {
    const r = scan.relations.get(i.nodeId) ?? {};
    if (r.parent) {
      withParent++;
      if (!board.has(r.parent.nodeId)) parentOffBoard++;
      if ((r.subIssues?.total ?? 0) > 0) nested++;
    }
    if (r.subIssues && r.subIssues.total > 0 && (r.subIssuesSummary?.total ?? 0) !== r.subIssues.total) summaryMismatch++;
  }
  return {
    ...c,
    withParent: has.parent ? withParent : null,
    parentOffBoard: has.parent ? parentOffBoard : null,
    nested: has.parent ? nested : null,
    summaryMismatch: has.summary ? summaryMismatch : null,
  };
}

export function formatNativeLine(c: NativeCounts): string {
  return [
    "github-check SUBISSUES NATIVE OK",
    `issues=${c.issues}`,
    `parents=${c.parents}`,
    `children=${c.total}`,
    `listed=${c.listed}`,
    `childOnBoard=${c.onBoard}`,
    `childOffBoard=${c.offBoard}`,
    `childNoAccess=${c.noAccess}`,
    `childOtherRepo=${c.otherRepo}`,
    `withParent=${dash(c.withParent)}`,
    `parentOffBoard=${dash(c.parentOffBoard)}`,
    `nested=${dash(c.nested)}`,
    `maxChildren=${c.max}`,
    `truncated=${c.truncated}`,
    `summaryMismatch=${dash(c.summaryMismatch)}`,
    `errPages=${c.errPages}`,
  ].join(" ");
}

export interface TrackedCounts extends ListCounts {
  trackedIn: number | null;
}

export function countTracked(scan: Scan, has: { trackedIn: boolean }): TrackedCounts {
  const c = countList(scan, (r) => r.trackedIssues);
  const trackedIn = scan.issues.filter((i) => (scan.relations.get(i.nodeId)?.trackedInTotal ?? 0) > 0).length;
  return { ...c, trackedIn: has.trackedIn ? trackedIn : null };
}

export function formatTrackedLine(c: TrackedCounts): string {
  return [
    "github-check SUBISSUES TRACKED OK",
    `issues=${c.issues}`,
    `parents=${c.parents}`,
    `refs=${c.total}`,
    `listed=${c.listed}`,
    `refOnBoard=${c.onBoard}`,
    `refOffBoard=${c.offBoard}`,
    `refNoAccess=${c.noAccess}`,
    `refOtherRepo=${c.otherRepo}`,
    `trackedIn=${dash(c.trackedIn)}`,
    `maxRefs=${c.max}`,
    `truncated=${c.truncated}`,
    `errPages=${c.errPages}`,
  ].join(" ");
}

// ---- Tasklist trong body ----

export type TasklistVia = "hash" | "repoHash" | "url";

export interface TasklistRef {
  readonly repo: string;
  readonly number: number;
  readonly via: TasklistVia;
  readonly checked: boolean;
}

/** Dòng task GFM: `-`/`*`/`+` hoặc `1.`/`1)`, rồi `[ ]`/`[x]`/`[X]`, rồi khoảng trắng (thiếu khoảng trắng không phải task). */
const TASK_LINE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[([ xX])\][ \t]+(.*)$/;
const URL_RE = /https?:\/\/[^\s)<>\]]+/g;
const REPO_HASH_RE = /(?<![\w/.-])([A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+)#(\d+)\b/g;
const HASH_RE = /(?<![\w/&#])#(\d+)\b/g;
const TASKLIST_BLOCK = /^[ \t]*(`{3,}|~{3,})[ \t]*\[tasklist\]/m;

/**
 * Tham chiếu issue trên các dòng task của một body: `#số` (repo của chính issue), `owner/repo#số`, URL issue cùng `host`.
 * Bỏ tham chiếu tới chính nó; trùng tính một (giữ lần đầu).
 */
export function parseTasklistRefs(body: string, own: { repo: string; number: number }, host: string): { refs: TasklistRef[]; tasklistBlock: boolean } {
  const refs: TasklistRef[] = [];
  const seen = new Set<string>([key(own.repo, own.number)]);
  const add = (repo: string, number: number, via: TasklistVia, checked: boolean) => {
    if (!Number.isSafeInteger(number) || number <= 0) return;
    const k = key(repo, number);
    if (seen.has(k)) return;
    seen.add(k);
    refs.push({ repo, number, via, checked });
  };
  for (const line of body.split(/\r?\n/)) {
    const m = TASK_LINE.exec(line);
    if (!m) continue;
    const checked = m[1] !== " ";
    let text = m[2]!;
    text = text.replace(URL_RE, (url) => {
      const parsed = parseIssueUrl(url, host);
      if (parsed.ok) add(parsed.repo, parsed.number, "url", checked);
      return " ";
    });
    text = text.replace(REPO_HASH_RE, (_all, repo: string, n: string) => {
      add(repo, Number(n), "repoHash", checked);
      return " ";
    });
    for (const h of text.matchAll(HASH_RE)) add(own.repo, Number(h[1]), "hash", checked);
  }
  return { refs, tasklistBlock: TASKLIST_BLOCK.test(body) };
}

export interface TasklistCounts {
  issues: number;
  parents: number;
  refs: number;
  refOnBoard: number;
  refOffBoard: number;
  refOtherRepo: number;
  viaHash: number;
  viaRepoHash: number;
  viaUrl: number;
  checked: number;
  maxRefs: number;
  tasklistBlocks: number;
  /** `null` khi không có lần quét Sub-issues gốc OK (in `-`). */
  alsoNative: number | null;
}

/** Đếm tasklist trên lần quét có `body`; `native` (nếu có) để đếm tham chiếu trùng sub-issue gốc của cùng issue. */
export function countTasklist(bodyScan: Scan, host: string, native: Scan | null): TasklistCounts {
  const board = new Set(bodyScan.issues.map((i) => key(i.repo, i.number)));
  const c: TasklistCounts = { issues: bodyScan.issues.length, parents: 0, refs: 0, refOnBoard: 0, refOffBoard: 0, refOtherRepo: 0, viaHash: 0, viaRepoHash: 0, viaUrl: 0, checked: 0, maxRefs: 0, tasklistBlocks: 0, alsoNative: native ? 0 : null };
  for (const i of bodyScan.issues) {
    const { refs, tasklistBlock } = parseTasklistRefs(bodyScan.relations.get(i.nodeId)?.body ?? "", i, host);
    if (tasklistBlock) c.tasklistBlocks++;
    if (refs.length === 0) continue;
    c.parents++;
    c.refs += refs.length;
    c.maxRefs = Math.max(c.maxRefs, refs.length);
    const nativeKeys = new Set((native?.relations.get(i.nodeId)?.subIssues?.nodes ?? []).flatMap((n) => (n ? [key(n.repo, n.number)] : [])));
    for (const r of refs) {
      const k = key(r.repo, r.number);
      if (board.has(k)) c.refOnBoard++;
      else c.refOffBoard++;
      if (r.repo.toLowerCase() !== i.repo.toLowerCase()) c.refOtherRepo++;
      if (r.via === "hash") c.viaHash++;
      else if (r.via === "repoHash") c.viaRepoHash++;
      else c.viaUrl++;
      if (r.checked) c.checked++;
      if (c.alsoNative !== null && nativeKeys.has(k)) c.alsoNative++;
    }
  }
  return c;
}

export function formatTasklistLine(c: TasklistCounts, bodyMs: number, pages: number): string {
  return [
    "github-check SUBISSUES TASKLIST OK",
    `issues=${c.issues}`,
    `parents=${c.parents}`,
    `refs=${c.refs}`,
    `refOnBoard=${c.refOnBoard}`,
    `refOffBoard=${c.refOffBoard}`,
    `refOtherRepo=${c.refOtherRepo}`,
    `viaHash=${c.viaHash}`,
    `viaRepoHash=${c.viaRepoHash}`,
    `viaUrl=${c.viaUrl}`,
    `checked=${c.checked}`,
    `maxRefs=${c.maxRefs}`,
    `tasklistBlocks=${c.tasklistBlocks}`,
    `alsoNative=${dash(c.alsoNative)}`,
    `bodyMs=${bodyMs}`,
    `pages=${pages}`,
  ].join(" ");
}

export interface CostFields {
  rel: "native" | "tracked";
  runs: number;
  scanMs: number;
  scanMsRel: number;
  /** Đã định dạng (`formatRatio` của 110). */
  ratio: string;
  pages: number;
  pagesRel: number;
}

export function formatCostLine(f: CostFields): string {
  return `github-check SUBISSUES COST OK rel=${f.rel} runs=${f.runs} scanMs=${f.scanMs} scanMsRel=${f.scanMsRel} ratio=${f.ratio} pages=${f.pages} pagesRel=${f.pagesRel}`;
}

// ---- Bước tay: so ba lần quét có `parent` + `subIssues` ----

export interface SubProbeComparison {
  issues: number;
  parentChanged: number;
  bumped: number;
  notBumped: number;
  childChanged: number;
  childBumped: number;
  childNotBumped: number;
  bumpedOther: number;
}

const childrenKey = (l: RelationList | undefined): string => (l ? `${l.total}:${l.nodes.map((n) => n?.nodeId ?? "?").sort().join("\n")}` : "0:");

/** So hai lần quét theo nodeId (issue chỉ có ở một lần quét không tính). */
export function compareRelationScans(before: Pick<Scan, "issues" | "relations">, after: Pick<Scan, "issues" | "relations">): SubProbeComparison {
  const prev = new Map(before.issues.map((i) => [i.nodeId, i] as const));
  const c: SubProbeComparison = { issues: after.issues.length, parentChanged: 0, bumped: 0, notBumped: 0, childChanged: 0, childBumped: 0, childNotBumped: 0, bumpedOther: 0 };
  for (const i of after.issues) {
    const p = prev.get(i.nodeId);
    if (!p) continue;
    const rb = before.relations.get(i.nodeId) ?? {};
    const ra = after.relations.get(i.nodeId) ?? {};
    const asParent = childrenKey(rb.subIssues) !== childrenKey(ra.subIssues);
    const asChild = (rb.parent?.nodeId ?? null) !== (ra.parent?.nodeId ?? null);
    const newer = Date.parse(i.updatedAt) > Date.parse(p.updatedAt);
    if (asParent) {
      c.parentChanged++;
      if (newer) c.bumped++;
      else c.notBumped++;
    }
    if (asChild) {
      c.childChanged++;
      if (newer) c.childBumped++;
      else c.childNotBumped++;
    }
    if (!asParent && !asChild && newer) c.bumpedOther++;
  }
  return c;
}

export type SubProbeOutcome = "bumped" | "not_bumped" | "mixed" | "no_change";

/** Cùng luật `probeResult` của 110. */
export function subProbeOutcome(changed: number, bumped: number, notBumped: number): SubProbeOutcome {
  if (changed === 0) return "no_change";
  if (bumped > 0 && notBumped > 0) return "mixed";
  return notBumped === 0 ? "bumped" : "not_bumped";
}

export function formatSubProbeLine(step: "add" | "remove", c: SubProbeComparison): string {
  return `github-check SUBPROBE step=${step} issues=${c.issues} parentChanged=${c.parentChanged} bumped=${c.bumped} notBumped=${c.notBumped} childChanged=${c.childChanged} childBumped=${c.childBumped} childNotBumped=${c.childNotBumped} bumpedOther=${c.bumpedOther}`;
}

export function formatSubProbeResult(add: SubProbeComparison, remove: SubProbeComparison): string {
  const o = (c: SubProbeComparison) => subProbeOutcome(c.parentChanged, c.bumped, c.notBumped);
  const oc = (c: SubProbeComparison) => subProbeOutcome(c.childChanged, c.childBumped, c.childNotBumped);
  return `github-check SUBPROBE RESULT add=${o(add)} remove=${o(remove)} childAdd=${oc(add)} childRemove=${oc(remove)}`;
}
