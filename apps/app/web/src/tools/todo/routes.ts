import { createRoute } from "@tanstack/react-router";
import { lazyPages } from "../../shared/router/lazy-pages.ts";
import { rootRoute } from "../../shared/router/root-route.ts";
import { requireTool } from "../../shared/router/tool-guard.ts";

const page = lazyPages(() => import("./pages.ts"));

export const todoBoardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/todo",
  beforeLoad: ({ context }) => requireTool("todo", context),
  component: page("TodoBoardPage"),
});

export const todoRoutes = [todoBoardRoute];
