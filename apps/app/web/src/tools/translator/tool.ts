import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconActivity, IconInbox, IconList, IconQueue, IconTranslate } from "../../shared/ui/Icons.tsx";
import { useQueuePausedBadge } from "./features/queue/index.ts";
import { useStatusBadge } from "./features/status/index.ts";
import { ViewingProjectTile } from "./features/viewing-project/index.ts";
import { useBell, useMarkAllRead } from "./features/unread/index.ts";

/** Tool Issue Translator trong shell (ADR-0017). */
export const translatorTool: ToolDefinition = {
  id: "translator",
  name: "Issue Translator",
  icon: IconTranslate,
  nav: [
    { label: "Inbox", icon: IconInbox, to: "/", testId: "nav-inbox", activeOn: ["/", "/issues/$id", "/onboarding"] },
    { label: "Backlog", icon: IconList, to: "/backlog", testId: "nav-backlog", activeOn: ["/backlog", "/projects/new"] },
    { label: "Hàng đợi", icon: IconQueue, to: "/queue", testId: "nav-queue", activeOn: ["/queue"], useBadge: useQueuePausedBadge, adminOnly: true, section: "admin" },
    { label: "Tình trạng", icon: IconActivity, to: "/status", testId: "nav-status", activeOn: ["/status"], useBadge: useStatusBadge, adminOnly: true, section: "admin" },
  ],
  sidebarHeader: ViewingProjectTile,
  bell: { useBell, useMarkAllRead },
};
