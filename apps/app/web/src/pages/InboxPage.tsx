import { Shell } from "../components/Shell.tsx";

export function InboxPage() {
  return (
    <Shell inboxCurrent topbar={<h1 className="topbar__title t-ui">Inbox</h1>}>
      <p data-testid="inbox-empty">Chưa có issue nào.</p>
    </Shell>
  );
}
