import { Outlet } from "@tanstack/react-router";
import { tools } from "../tool-registry.ts";
import { Sidebar } from "./Sidebar.tsx";
import styles from "./AppShell.module.css";

/** Layout gốc của "Bridge Tools": sidebar trái (dựng từ tool registry) + vùng nội dung của route (`PageLayout`). */
export function AppShell() {
  return (
    <div className={styles.app}>
      <div className={styles.shell}>
        <Sidebar tools={tools} />
        <Outlet />
      </div>
    </div>
  );
}
