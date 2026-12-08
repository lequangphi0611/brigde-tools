import { getJson, type FetchResult } from "../../../../shared/api/get-json.ts";
import { viewingProjectQueryKey } from "../../shared/viewing-project.ts";

/** Một project trong `GET /api/viewing-project` (khớp `ViewingProjectInfo` phía server; web không import server). */
export interface ViewingProjectDto {
  readonly seq: number;
  readonly title: string | null;
  readonly owner: string;
  readonly ownerType: "org" | "user";
  readonly number: number;
  /** Số issue chưa đọc trên board của project (048). */
  readonly unreadCount: number;
}

/** Hình JSON của `GET /api/viewing-project` (048): project đang xem hiệu lực (null khi chưa có project nào) + mọi project xem được. */
export interface ViewingProjectsDto {
  readonly project: ViewingProjectDto | null;
  readonly projects: readonly ViewingProjectDto[];
}

export { viewingProjectQueryKey };

export const fetchViewingProjects = (signal?: AbortSignal): Promise<FetchResult<ViewingProjectsDto>> =>
  getJson("/api/viewing-project", signal, (j) => j as ViewingProjectsDto);
