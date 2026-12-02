import type { ToolDefinition } from "../../shared/router/tool-definition.ts";
import { IconInbox, IconTranslate } from "../../shared/ui/Icons.tsx";

/** Tool Issue Translator trong shell (ADR-0017). */
export const translatorTool: ToolDefinition = {
  id: "translator",
  name: "Issue Translator",
  icon: IconTranslate,
  nav: [{ label: "Inbox", icon: IconInbox, to: "/", testId: "nav-inbox", activeOn: ["/", "/issues/$id"] }],
};
