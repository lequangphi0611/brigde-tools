import { getJson } from "../../../shared/api/get-json.ts";
import { linesOf, saveResultOf, type OwnersSaveResult } from "./member-owners-logic.ts";
import { pickProjectManage, type ProjectManageDto, type RestrictedErrorCode } from "./project-list-logic.ts";

/**
 * `PUT /api/projects/member-owners` (118 D-5, chỉ admin): gửi mọi dòng của ô như đã gõ. Không ném: mạng hỏng hay hình lạ → `unknown`.
 * Đọc danh sách dùng chung query của translator (`tools/translator/shared/member-owners.ts`, khoá `["translator","member-owners"]`).
 */
export async function putMemberOwners(text: string): Promise<OwnersSaveResult> {
  const lines = linesOf(text);
  try {
    const res = await fetch("/api/projects/member-owners", {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ owners: lines }),
    });
    return saveResultOf(res.status, await res.json().catch(() => undefined), lines);
  } catch {
    return saveResultOf(null, undefined, lines);
  }
}

/** `GET /api/projects/manage` (120a D-7, `adminOnly`). Query function: ném khi lỗi để `useQuery` vào trạng thái lỗi. */
export async function fetchProjectManage({ signal }: { readonly signal?: AbortSignal }): Promise<ProjectManageDto> {
  const res = await getJson("/api/projects/manage", signal, pickProjectManage);
  if (res.kind !== "ok") throw new Error("projects/manage unavailable");
  return res.data;
}

/** `PUT /api/projects/manage/seen { upTo }` (120a UI-4). Ném khi không 2xx (lỗi im lặng ở nơi gọi; lần mở sau gửi lại). */
export async function putProjectsSeen(upTo: string): Promise<void> {
  const res = await fetch("/api/projects/manage/seen", {
    method: "PUT",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ upTo }),
  });
  if (!res.ok) throw new Error(`projects/manage/seen ${res.status}`);
}

export type RestrictedResult = { readonly kind: "ok"; readonly seq: number; readonly restricted: boolean } | { readonly kind: "error"; readonly code: RestrictedErrorCode };

/** Mã trạng thái + thân của `PUT /api/projects/:seq/restricted` → kết quả (thuần, có test). `status` null = lỗi mạng. */
export function restrictedResultOf(status: number | null, json: unknown): RestrictedResult {
  const b = typeof json === "object" && json !== null ? (json as Record<string, unknown>) : {};
  if (status === 200 && typeof b["seq"] === "number" && typeof b["restricted"] === "boolean") return { kind: "ok", seq: b["seq"], restricted: b["restricted"] };
  if (status === 404 && b["error"] === "project_not_found") return { kind: "error", code: "project_not_found" };
  return { kind: "error", code: "unknown" };
}

/** `PUT /api/projects/:seq/restricted { restricted }` (119 D-8, route `write`, chỉ admin). Không ném. */
export async function putProjectRestricted(seq: number, restricted: boolean): Promise<RestrictedResult> {
  try {
    const res = await fetch(`/api/projects/${seq}/restricted`, {
      method: "PUT",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ restricted }),
    });
    return restrictedResultOf(res.status, await res.json().catch(() => undefined));
  } catch {
    return restrictedResultOf(null, undefined);
  }
}
