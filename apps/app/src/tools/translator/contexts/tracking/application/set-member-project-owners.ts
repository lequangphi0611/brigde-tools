import { normalizeMemberProjectOwners } from "../domain/member-project-owners.ts";
import type { MemberProjectOwners } from "./member-project-owners.port.ts";
import { formatMemberOwnersLine } from "./projects-line.ts";

export type SetMemberProjectOwnersResult =
  | { readonly ok: true; readonly owners: readonly string[] }
  | { readonly ok: false; readonly error: "invalid_owner"; readonly index: number }
  | { readonly ok: false; readonly error: "too_many" };

/**
 * Admin đặt danh sách owner cho phép member tự thêm board (118, D-1): chuẩn hoá rồi thay toàn bộ (ghi sau thắng). Lỗi → không ghi,
 * không log. Ghi xong in một dòng `[projects] MEMBER_OWNERS count=<n>` (không tên owner). Không event.
 */
export class SetMemberProjectOwners {
  constructor(private readonly deps: { readonly owners: MemberProjectOwners; readonly log: (line: string) => void }) {}

  run(input: readonly string[]): SetMemberProjectOwnersResult {
    const normalized = normalizeMemberProjectOwners(input);
    if (!normalized.ok) return normalized;
    this.deps.owners.replace(normalized.owners);
    this.deps.log(formatMemberOwnersLine(normalized.owners.length));
    return { ok: true, owners: normalized.owners };
  }
}
