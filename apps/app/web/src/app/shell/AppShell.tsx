import { Outlet, useRouterState } from "@tanstack/react-router";
import { tools } from "../tool-registry.ts";
import { bannerTools } from "../identity/tool-access.ts";
import { useSession } from "../identity/use-session.ts";
import { PageLoading } from "./PageLoading.tsx";
import { hasSidebar } from "./shell-layout.ts";
import { Sidebar } from "./Sidebar.tsx";
import { WhatsNewHost } from "../whats-new/index.ts";
import { NewVersionHost } from "../new-version/index.ts";
import { MessageBar } from "../messages/index.ts";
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
 * Layout gốc của "Bridge Tools": menu trái (dựng từ tool registry) + thanh tin quan trọng (223) và banner của tool (092), cả hai có thể không có, + vùng nội dung của route (`PageLayout`).
 * Modal Có gì mới (126) gắn cùng nhánh có sidebar, ngoài lưới `.shell`: mỗi lần nhánh này gắn với phiên đã đăng nhập thì hỏi một lần.
 * Gợi ý bản mới (129) gắn **một lần** ở vị trí thứ hai của Fragment, chung cho cả hai nhánh: đổi nhánh (đăng nhập, `/login` ↔ trang có sidebar)
 * chỉ thay phần tử thứ nhất, `NewVersionHost` không bị gắn lại (D-8); đứng sau nội dung nên ở cuối thứ tự Tab.
 * Dòng "Đang tải trang…" (199) đứng sau cùng, cũng chung cho cả hai nhánh.
 */
export function AppShell() {
  // Theo trang đang hiện, không theo địa chỉ đang tới: đổi khung trong lúc chờ là gắn lại trang cũ (mất chữ đang gõ ở form đăng nhập).
  const pathname = useRouterState({ select: (s) => s.matches.at(-1)?.pathname ?? s.location.pathname });
  // /setup, /login, /change-password (060) và /invite/* (059) vẽ không có sidebar (029).
  const sidebar = hasSidebar(pathname);
  return (
    <>
      {sidebar ? (
        <div className={styles.app}>
          <div className={styles.shell}>
            <Sidebar tools={tools} />
            {/* Một ô lưới cho mọi thứ không phải `main` (223): thanh tin ở trên, banner của tool ở dưới. Trống thì cao 0. */}
            <div className={styles.banners} data-testid="shell-banners">
              <MessageBar />
              <ToolBanners />
            </div>
            <Outlet />
          </div>
          <div className={styles.frame} aria-hidden="true" />
          <WhatsNewHost />
        </div>
      ) : (
        <Outlet />
      )}
      <NewVersionHost layout={sidebar ? "sidebar" : "plain"} />
      <PageLoading layout={sidebar ? "sidebar" : "plain"} />
    </>
  );
}
