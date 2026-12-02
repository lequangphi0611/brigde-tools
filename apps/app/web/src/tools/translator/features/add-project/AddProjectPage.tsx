import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { PageLayout, TopbarTitle } from "../../../../shared/ui/PageLayout.tsx";
import { AddProjectWizard, type WizardLocation } from "./AddProjectWizard.tsx";
import styles from "./AddProjectPage.module.css";

const route = getRouteApi("/projects/new");

/** Trang `/projects/new`: wizard 3 bước (không có bước Môi trường) cho người đã có project. */
export function AddProjectPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const onNavigate = (to: WizardLocation, options?: { readonly replace: boolean }): void =>
    void navigate({ to: "/projects/new", search: { step: to.step, ...(to.url !== undefined ? { url: to.url } : {}) }, replace: options?.replace ?? false });
  return (
    <PageLayout topbar={<TopbarTitle>Thêm project</TopbarTitle>} data-testid="add-project-page">
      <div className={styles.body}>
        <p className="t-body">Dán URL project Projects v2 để theo dõi thêm một board. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ.</p>
        <AddProjectWizard flow="add" step={search.step} url={search.url} onNavigate={onNavigate} />
      </div>
    </PageLayout>
  );
}
