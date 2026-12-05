const COMMIT = /^[0-9a-f]{7,40}$/;
const SUFFIX = /-([0-9a-f]{7,40})$/;

export type CommitResult = { readonly ok: true; readonly commit: string | null } | { readonly ok: false };

/** Thứ tự: cờ `--commit` (sai dạng → lỗi) → hậu tố tên thư mục nguồn `brigde-tools-<sha>` → null (ADR-0026). */
export function commitFromSource(folderName: string, flag: string | undefined): CommitResult {
  if (flag !== undefined) return COMMIT.test(flag) ? { ok: true, commit: flag } : { ok: false };
  const m = SUFFIX.exec(folderName);
  return { ok: true, commit: m ? m[1]! : null };
}
