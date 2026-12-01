import { InboxPage } from "./pages/InboxPage.tsx";
import { IssuePage } from "./pages/IssuePage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { parseRoute } from "./lib/route.ts";

export function App() {
  const route = parseRoute(location.pathname);
  if (route.kind === "inbox") return <InboxPage />;
  if (route.kind === "issue") return <IssuePage key={route.id} issueId={route.id} />;
  return <NotFoundPage />;
}
