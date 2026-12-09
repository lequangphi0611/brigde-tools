import { Link } from "@tanstack/react-router";
import { PageLayout } from "../shared/ui/PageLayout.tsx";
import { PageMessage, PageMessageMuted } from "../shared/ui/PageMessage.tsx";
import { noAccessCopy, noAccessReason } from "./identity/tool-access.ts";
import { useSession } from "./identity/use-session.ts";
import { tools } from "./tool-registry.ts";
import styles from "./NoAccessPage.module.css";

interface NoAccessPageProps {
  readonly toolId: string;
  /** Trang chỉ admin của tool được cấp (061): biến thể `data-reason="admin"`. */
  readonly adminOnly?: boolean;
}

/**
 * Trang "chưa được cấp quyền" (030): route của một tool mà người dùng không thấy. Cùng mẫu `NotFoundPage` (shell đầy đủ, thanh trên
 * trống, URL giữ nguyên). Không gọi API của tool, không vẽ loading.
 */
export function NoAccessPage({ toolId, adminOnly = false }: NoAccessPageProps) {
  const session = useSession();
  const reason = adminOnly ? "admin" : noAccessReason(tools, session);
  const copy = noAccessCopy(reason, tools.find((t) => t.id === toolId)?.name ?? toolId);
  return (
    <PageLayout data-testid="no-access-page" data-reason={reason} {...(reason !== "no-tools" ? { "data-tool": toolId } : {})}>
      <PageMessage
        title={copy.title}
        action={
          <Link to="/account" className={`${styles.link} t-ui`} data-testid="no-access-account">
            {copy.link}
          </Link>
        }
      >
        <p className="t-body">{copy.message}</p>
        <PageMessageMuted>{copy.hint}</PageMessageMuted>
      </PageMessage>
    </PageLayout>
  );
}
