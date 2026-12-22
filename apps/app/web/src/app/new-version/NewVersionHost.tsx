import { useNewVersion } from "./use-new-version.ts";
import { NewVersionNotice, type NewVersionLayout } from "./NewVersionNotice.tsx";

/**
 * Gợi ý bản mới của shell (129): gắn **một lần** ở vị trí ổn định của `AppShell`, chung cho nhánh có và không có sidebar (D-8),
 * ở mọi trang kể cả `/login`, `/setup`, `/change-password`, `/invite/*` (D-4). Không có bản mới → không vẽ gì.
 */
export function NewVersionHost({ layout }: { readonly layout: NewVersionLayout }) {
  const { available, reload } = useNewVersion();
  if (!available) return null;
  return <NewVersionNotice layout={layout} onReload={reload} />;
}
