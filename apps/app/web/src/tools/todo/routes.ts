import { createRoute } from "@tanstack/react-router";
import { rootRoute } from "../../shared/router/root-route.ts";
import { requireTool } from "../../shared/router/tool-guard.ts";
import { TodoBoardPage } from "./features/board/index.ts";

export const todoBoardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/todo",
  beforeLoad: ({ context }) => requireTool("todo", context),
  component: TodoBoardPage,
});

export const todoRoutes = [todoBoardRoute];
