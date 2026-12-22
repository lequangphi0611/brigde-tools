import { tools } from "../tool-registry.ts";
import { useWhatsNew } from "./use-whats-new.ts";
import { WhatsNewDialog } from "./WhatsNewDialog.tsx";

/**
 * Modal Có gì mới của shell (126, D-1): gắn trong nhánh có sidebar của `AppShell`. Không có đợt, đang tải, lỗi, hoặc đã đóng → không vẽ gì
 * (không DOM, không thông báo).
 */
export function WhatsNewHost() {
  const { batches, close } = useWhatsNew();
  if (batches === null) return null;
  return <WhatsNewDialog batches={batches} tools={tools} onClose={close} />;
}
