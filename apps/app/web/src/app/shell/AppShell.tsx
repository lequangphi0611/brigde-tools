import { Outlet, useLocation } from "@tanstack/react-router";
import { tools } from "../tool-registry.ts";
import { hasSidebar } from "./shell-layout.ts";
import { Sidebar } from "./Sidebar.tsx";
import styles from "./AppShell.module.css";

/** Layout gốc của "Bridge Tools": sidebar trái (dựng từ tool registry) + vùng nội dung của route (`PageLayout`). */
export function AppShell() {
  const { pathname } = useLocation();
  // /setup, /login, /change-password (060) và /invite/* (059) vẽ không có sidebar (029).
  if (!hasSidebar(pathname)) return <Outlet />;
  return (
    <div className={styles.app}>
      <div className={styles.shell}>
        <Sidebar tools={tools} />
        <Outlet />
      </div>
    </div>
  );
}
