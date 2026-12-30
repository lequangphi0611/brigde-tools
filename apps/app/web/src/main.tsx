// CSS toàn cục nạp trước mọi CSS module để lớp của module (cùng độ ưu tiên) thắng `.t-*`.
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installClientErrorReporting } from "./app/client-errors/install-client-errors.ts";
import { queryClient } from "./app/query-client.ts";
import { createSessionRevalidator, installSessionExpiry } from "./app/identity/session-expiry.ts";
import { router } from "./app/router.tsx";
import { installUsageReporting } from "./app/usage/install-usage.ts";
import { installChangeFeed } from "./shared/api/change-feed/index.ts";

installSessionExpiry(router, queryClient);
installUsageReporting(router, queryClient);
installClientErrorReporting(router, queryClient);
installChangeFeed(queryClient, createSessionRevalidator(router, queryClient));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
