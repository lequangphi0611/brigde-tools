import { Outlet, useLocation } from "@tanstack/react-router";
import { tools } from "../tool-registry.ts";
import { bannerTools } from "../identity/tool-access.ts";
import { useSession } from "../identity/use-session.ts";
import { hasSidebar } from "./shell-layout.ts";
import { Sidebar } from "./Sidebar.tsx";
import { WhatsNewHost } from "../whats-new/index.ts";
import styles from "./AppShell.module.css";

/**
 * Banner của các tool (092 D-10, ADR-0017 "Bổ sung 092"): một component cho mỗi tool hiển thị có `banner`, chỉ khi đã biết phiên (không mount
 * cho người không thấy tool, không request API của tool đó). Component trả `null` thì không có DOM: lưới của `.shell` để hàng banner cao 0.
 */
function ToolBanners() {
  const session = useSession();
  return (
    <>
      {bannerTools(tools, session).map((tool) => {
        const Banner = tool.banner;
        return Banner ? <Banner key={tool.id} /> : null;
      })}
    </>
  );
}

/**
 * Layout gốc của "Bridge Tools": sidebar trái (dựng từ tool registry) + banner của tool (092, có thể không có) + vùng nội dung của route (`PageLayout`).
 * Modal Có gì mới (126) gắn cùng nhánh có sidebar, ngoài lưới `.shell`: mỗi lần nhánh này gắn với phiên đã đăng nhập thì hỏi một lần.
 */
export function AppShell() {
  const { pathname } = useLocation();
  // /setup, /login, /change-password (060) và /invite/* (059) vẽ không có sidebar (029).
  if (!hasSidebar(pathname)) return <Outlet />;
  return (
    <div className={styles.app}>
      <div className={styles.shell}>
        <Sidebar tools={tools} />
        <ToolBanners />
        <Outlet />
      </div>
      <WhatsNewHost />
    </div>
  );
}
