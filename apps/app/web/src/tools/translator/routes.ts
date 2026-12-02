import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../shared/router/root-route.ts";
import { InboxPage } from "./features/inbox/index.ts";
import { IssueRoute } from "./features/issue-reader/index.ts";

/**
 * Route của tool Issue Translator. Giữ nguyên URL `/` và `/issues/<encodeURIComponent(id)>`: toast (ADR-0005) và e2e đã khoá
 * phụ thuộc vào chúng. Tool sau dùng tiền tố `/<tool-id>/…`.
 */
export const inboxRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: InboxPage });
export const issueRoute = createRoute({ getParentRoute: () => rootRoute, path: "/issues/$id", component: IssueRoute });

export const translatorRoutes = [inboxRoute, issueRoute] as const;
