import { linesOf, saveResultOf, type OwnersSaveResult } from "./member-owners-logic.ts";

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
