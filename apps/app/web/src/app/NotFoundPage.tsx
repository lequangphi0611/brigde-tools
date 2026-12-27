import { Link } from "@tanstack/react-router";
import { PageLayout } from "../shared/ui/PageLayout.tsx";
import { PageMessage } from "../shared/ui/PageMessage.tsx";

/** Đường lạ: shell đầy đủ, thanh trên trống, không mục điều hướng nào `aria-current`. */
export function NotFoundPage() {
  return (
    <PageLayout>
      <PageMessage title="Không tìm thấy trang" action={<Link to="/">Về trang chính</Link>} />
    </PageLayout>
  );
}
