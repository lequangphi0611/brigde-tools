import { BACKUP_FILE_PATTERN } from "./deploy-record.ts";
import { RELEASE_ID_PATTERN } from "./release-id.ts";

/** AC-15: giữ `keep` id mới nhất (sắp theo id) và không bao giờ xoá current/previous; mục không đúng dạng id không đụng. Trả các id cần xoá. */
export function releasesToPrune(names: readonly string[], current: string, previous: string | null, keep = 3): string[] {
  const ids = names.filter((n) => RELEASE_ID_PATTERN.test(n)).sort().reverse();
  const kept = new Set(ids.slice(0, keep));
  kept.add(current);
  if (previous !== null) kept.add(previous);
  return ids.filter((id) => !kept.has(id));
}

/** AC-15: giữ `keep` file `app-*.db` mới nhất theo tên cộng file được `deploy.json` tham chiếu; file khác không đụng. */
export function backupsToPrune(names: readonly string[], referenced: string | null, keep = 3): string[] {
  const files = names.filter((n) => BACKUP_FILE_PATTERN.test(n)).sort().reverse();
  const kept = new Set(files.slice(0, keep));
  if (referenced !== null) kept.add(referenced);
  return files.filter((f) => !kept.has(f));
}
