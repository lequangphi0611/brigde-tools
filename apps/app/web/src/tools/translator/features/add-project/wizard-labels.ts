import type { InspectOkDto } from "./api.ts";
import { ownersText } from "../../shared/member-owners.ts";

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

/** Trạng thái dòng `wizard-member-owners` (118 UI-4). */
export type MemberOwnersLineState = "loading" | "error" | "empty" | "ok";

/** Dòng owner được phép ở bước Project của member (118 UI-4): `data-state` + câu. */
export function memberOwnersLine(owners: readonly string[] | null, state: "loading" | "error" | "ok"): { readonly state: MemberOwnersLineState; readonly text: string } {
  if (state === "loading") return { state, text: "Đang tải danh sách owner được phép…" };
  if (state === "error" || owners === null) return { state: "error", text: "Chưa tải được danh sách owner được phép. App vẫn kiểm owner khi bạn bấm Kiểm tra." };
  if (owners.length === 0) return { state: "empty", text: "Admin chưa cho phép member thêm board nào. Bấm Kiểm tra sẽ báo lỗi; nhờ admin nếu cần thêm board." };
  return { state: "ok", text: `Admin cho phép member thêm board của: ${ownersText(owners)}. Board bạn thêm chỉ bạn và admin xem được.` };
}
