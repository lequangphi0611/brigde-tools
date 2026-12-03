import type { InspectOkDto } from "./api.ts";

export const MAX_REPO_LINES = 5;

/** Tên project: `title` nguyên văn; chưa có (null hoặc rỗng) → `owner/number`. */
export const projectTitle = (p: InspectOkDto["project"]): string => (p.title !== null && p.title.trim() !== "" ? p.title : projectRef(p));
export const projectRef = (p: Pick<InspectOkDto["project"], "owner" | "number">): string => `${p.owner}/${p.number}`;
export const ownerTypeLabel = (t: "org" | "user"): string => (t === "org" ? "Tổ chức (org)" : "Người dùng (user)");

/** Mẫu repo: chỉ 100 item đầu, nên board lớn hơn thì nhãn nói rõ. */
export function reposLabel(itemCount: number, sampleItems: number): string {
  return itemCount > sampleItems ? `Repo (trong ${sampleItems} item đầu)` : "Repo";
}

export interface RepoLines {
  readonly lines: readonly string[];
  /** Số repo bị rút gọn thành "và {k} repo khác". */
  readonly more: number;
}

export function repoLines(repos: InspectOkDto["sample"]["repos"]): RepoLines {
  return { lines: repos.slice(0, MAX_REPO_LINES).map((r) => `${r.repo} · ${r.issues} issue`), more: Math.max(0, repos.length - MAX_REPO_LINES) };
}

export const EMPTY_REPOS = "Chưa có issue nào trong mẫu.";
export const moreReposLine = (k: number): string => `và ${k} repo khác`;
export const inaccessibleLine = (n: number): string => `${n} item không có quyền xem. App bỏ qua các item này khi quét.`;
