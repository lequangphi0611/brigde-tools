import type { ViewingProjectDto } from "./api.ts";

type ProjectName = Pick<ViewingProjectDto, "title" | "owner" | "number">;

const hasTitle = (p: ProjectName): p is ProjectName & { readonly title: string } => p.title !== null && p.title.trim() !== "";

/** `owner/number`. */
export const projectRefText = (p: ProjectName): string => `${p.owner}/${p.number}`;

/** Tên hiển thị: `title`, hoặc `owner/number` khi project chưa có tên trên GitHub. */
export const projectDisplayName = (p: ProjectName): string => (hasTitle(p) ? p.title : projectRefText(p));

/** Dòng ref của card trên `/projects`: `owner/number`, hoặc ghi chú khi tên đang là `owner/number`. */
export const cardRefText = (p: ProjectName): string => (hasTitle(p) ? projectRefText(p) : "Chưa có tên trên GitHub");

/** Dòng ref trên ô sidebar: bỏ khi không có title (tên đã là `owner/number`). */
export const tileRefText = (p: ProjectName): string | null => (hasTitle(p) ? projectRefText(p) : null);

/** Đích của ô sidebar: member luôn tới `/projects` (031); admin: ≥ 2 project xem được → đổi project; đúng 1 → thêm project. */
export const tileTarget = (projectCount: number, isAdmin: boolean): "/projects" | "/projects/new" => (!isAdmin || projectCount >= 2 ? "/projects" : "/projects/new");

/** Tên truy cập của ô sidebar. */
export const tileAccessibleName = (p: ProjectName, projectCount: number, isAdmin: boolean): string =>
  `Project đang xem ${[projectDisplayName(p), tileRefText(p)].filter((s) => s !== null).join(" ")}, ${!isAdmin || projectCount >= 2 ? "đổi project" : "thêm project"}`;

/** Copy lỗi đổi project (048 AC-13); 404 thêm câu báo danh sách đã làm mới. */
export const switchErrorCopy = (result: "not_found" | "error"): { readonly title: string; readonly detail: string | null } =>
  result === "not_found"
    ? { title: "Không đổi được project: project không còn được theo dõi.", detail: "Danh sách bên dưới đã được làm mới." }
    : { title: "Không đổi được project: app không phản hồi.", detail: null };
