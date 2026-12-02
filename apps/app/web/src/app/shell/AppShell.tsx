import type { ReactNode } from "react";
import { IconInbox, IconTranslate } from "./Icons.tsx";

interface ShellProps {
  /** `aria-current="page"` trên `nav-inbox`: ở `/` và mọi `/issues/*`, không ở đường lạ. */
  readonly inboxCurrent: boolean;
  /** Nội dung thanh trên (trail / h1 / nhóm "Hiển thị"); trống ở đường lạ. */
  readonly topbar?: ReactNode;
  readonly mainProps?: Record<string, string>;
  readonly children: ReactNode;
}

/** App shell "Bridge Tools": sidebar trái (tool Issue Translator → Inbox) + vùng nội dung có thanh trên. */
export function Shell({ inboxCurrent, topbar, mainProps, children }: ShellProps) {
  return (
    <div className="app">
      <div className="shell">
        <div className="sidebar" data-testid="app-sidebar">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">B</span>
            <span className="brand__name t-ui">Bridge Tools</span>
          </div>
          <nav className="nav" aria-label="Điều hướng">
            <p className="nav__group t-label" id="nav-tools-label">Công cụ</p>
            <ul className="nav__list" aria-labelledby="nav-tools-label">
              <li>
                <span className="nav__tool-name t-ui">
                  <IconTranslate />
                  Issue Translator
                </span>
                <ul className="nav__sub">
                  <li>
                    <a className="nav__item t-ui" href="/" data-testid="nav-inbox" {...(inboxCurrent ? { "aria-current": "page" as const } : {})}>
                      <IconInbox />
                      Inbox
                    </a>
                  </li>
                </ul>
              </li>
            </ul>
          </nav>
        </div>
        <main className="main" {...mainProps}>
          <div className="topbar">{topbar}</div>
          <div className="page">{children}</div>
        </main>
      </div>
    </div>
  );
}

/** Trail của trang issue: "Inbox" (chữ, không link) / `repo#number` hoặc "Issue". */
export function Trail({ label }: { readonly label: string }) {
  return (
    <p className="trail t-ui">
      <span className="trail__muted">Inbox</span>
      <span className="trail__sep" aria-hidden="true">/</span>
      <span>{label}</span>
    </p>
  );
}
