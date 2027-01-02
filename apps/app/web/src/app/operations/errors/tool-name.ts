import { toolDisplayName } from "../../admin/invites/invite-logic.ts";
import { tools as registry } from "../../tool-registry.ts";

/** Tên tool hiện ở hai trang Lỗi; `app` là lỗi không thuộc tool nào. */
export const toolName = (id: string): string => (id === "app" ? "Toàn app" : toolDisplayName(registry, id));
