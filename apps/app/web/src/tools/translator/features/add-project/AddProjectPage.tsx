import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { AddProjectWizard, type WizardLocation } from "./AddProjectWizard.tsx";
import styles from "./AddProjectPage.module.css";

const route = getRouteApi("/projects/new");

const LEAD = "Dán URL project Projects v2 để theo dõi thêm một board. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ.";
/** Câu thêm vào câu dẫn của member (118 UI-4). */
const MEMBER_LEAD_EXTRA = "Board bạn thêm chỉ bạn và admin xem được.";
/** (119 UI-1, GATE 2 điểm 9) Câu thêm sau câu member của 118: dán URL board đồng nghiệp đã thêm để tự mở quyền xem. */
const MEMBER_LEAD_SELF_GRANT = "Board đồng nghiệp đã thêm vào app cũng dán URL ở đây: nếu admin cho phép, bạn tự mở được quyền xem.";

/** Trang `/projects/new`: wizard 3 bước (không có bước Môi trường) cho người đã có project; member (118) khi admin đã cho phép owner. */
export function AddProjectPage() {
  const search = route.useSearch();
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const onNavigate = (to: WizardLocation, options?: { readonly replace: boolean }): void =>
    void navigate({ to: "/projects/new", search: { step: to.step, ...(to.url !== undefined ? { url: to.url } : {}) }, replace: options?.replace ?? false });
  return (
    <PageLayout width="form" topbar={<TopbarTitle>Thêm project</TopbarTitle>} data-testid="add-project-page">
      <div className={styles.body}>
        <p className="t-body">{isAdmin ? LEAD : `${LEAD} ${MEMBER_LEAD_EXTRA} ${MEMBER_LEAD_SELF_GRANT}`}</p>
        <AddProjectWizard flow="add" step={search.step} url={search.url} onNavigate={onNavigate} />
      </div>
    </PageLayout>
  );
}
