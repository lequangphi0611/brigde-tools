import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { PageLayout } from "../../../../shared/ui/PageLayout.tsx";
import { AddProjectWizard, resolveStep, type WizardLocation } from "../add-project/index.ts";
import { useConfigFile } from "./use-onboarding.ts";
import styles from "./OnboardingPage.module.css";

const route = getRouteApi("/onboarding");

const CONFIG_SAMPLE = `{
  "projects": [
    {
      "owner": "<tên org hoặc user>",
      "ownerType": "org",
      "number": <số project>,
      "statusField": "Status",
      "closedStatuses": ["<tên cột đã đóng>"]
    }
  ]
}`;

const KEYS: readonly (readonly [string, string])[] = [
  ["owner", "Tên org hoặc user sở hữu project, lấy trong URL project: …/orgs/<owner>/projects/<number>."],
  ["ownerType", "org nếu URL có /orgs/, user nếu URL có /users/."],
  ["number", "Số project trong URL, viết dạng số, không có ngoặc kép."],
  ["statusField", "Tên trường trạng thái trên board. Bỏ trống thì là Status."],
  ["closedStatuses", "Tên các cột coi là đã đóng. Không có thì để []."],
];

/** Cách khác (022): thêm project bằng file cấu hình. Chỉ hiện ở bước Môi trường của wizard; giữ testid của e2e 022. */
function ConfigFileAlternative() {
  const configFile = useConfigFile();
  return (
    <section className={styles.alt} aria-labelledby="onboarding-alt-title">
      <div className={styles.altHead}>
        <h2 id="onboarding-alt-title" className="t-title-section">Cách khác: thêm bằng file cấu hình</h2>
        <p className="t-body">Dùng khi muốn khai báo nhiều project một lần, hoặc giữ cấu hình trong file để chép sang máy khác. App chỉ đọc file lúc khởi động.</p>
      </div>
      <ol className={styles.steps} aria-label="Các bước thêm project bằng file cấu hình">
        <li className={styles.step}>
          <span className={styles.num} aria-hidden="true">1</span>
          <div className={styles.stepBody}>
            <h3 className="t-body-strong">Mở file cấu hình</h3>
            {configFile !== null ? (
              <p className="t-body">
                File nằm ở: <code className={`${styles.path} t-code`} data-testid="onboarding-config-path">{configFile}</code>
              </p>
            ) : (
              <p className="t-body">
                File <code className="t-code">config.json</code> nằm trong thư mục dữ liệu của app (thư mục có file <code className="t-code">app.db</code> và thư mục <code className="t-code">logs</code>).
              </p>
            )}
          </div>
        </li>
        <li className={styles.step}>
          <span className={styles.num} aria-hidden="true">2</span>
          <div className={styles.stepBody}>
            <h3 className="t-body-strong">Thêm khối <code className="t-code">projects</code></h3>
            <p className="t-body">
              Thêm khoá <code className="t-code">projects</code> vào object ngoài cùng của file, giữ nguyên các khoá đang có. Mỗi project là một phần tử. Nếu file đã có khoá <code className="t-code">project</code> (một project), chuyển nó thành phần tử đầu của <code className="t-code">projects</code>; không để cả hai. Thay phần trong <code className="t-code">{"< >"}</code> bằng thông tin project của bạn:
            </p>
            <pre className={`${styles.pre} t-code`} data-testid="onboarding-config-sample">{CONFIG_SAMPLE}</pre>
            <dl className={`${styles.keys} t-meta`}>
              {KEYS.map(([k, d]) => (
                <div key={k} className={styles.keyRow}>
                  <dt><code className="t-code">{k}</code></dt>
                  <dd>{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </li>
        <li className={styles.step} data-testid="onboarding-restart-hint">
          <span className={styles.num} aria-hidden="true">3</span>
          <div className={styles.stepBody}>
            <h3 className="t-body-strong">Khởi động lại app</h3>
            <p className="t-body">App chỉ đọc cấu hình lúc khởi động. Tắt app (Ctrl+C trong cửa sổ đang chạy app) rồi chạy lại:</p>
            <pre className={`${styles.pre} t-code`}>pnpm start</pre>
            <p className="t-body">Khi app chạy lại, bấm “Inbox” hoặc tải lại trang này.</p>
            <p className={`${styles.muted} t-meta`}>
              Nếu cửa sổ in <code className="t-code">[startup] FAIL config_invalid field=…</code>, sửa đúng trường được nêu rồi chạy lại.
            </p>
          </div>
        </li>
      </ol>
    </section>
  );
}

/** Màn "Chưa có project nào" (022, 013b): wizard 4 bước + khối "Cách khác" (file cấu hình) ở bước đầu. Thanh trên để trống để chỉ có một h1. */
export function OnboardingPage() {
  const search = route.useSearch();
  const navigate = useNavigate();
  const onNavigate = (to: WizardLocation, options?: { readonly replace: boolean }): void =>
    void navigate({ to: "/onboarding", search: { step: to.step, ...(to.url !== undefined ? { url: to.url } : {}) }, replace: options?.replace ?? false });
  // Bước rules/confirm không có kết quả kiểm thì wizard tự về Project, nên chỉ cần biết có đang ở bước Môi trường không.
  const showAlternative = resolveStep("onboarding", search.step, true) === "env";
  return (
    <PageLayout data-testid="onboarding-page">
      <div className={styles.body}>
        <header className={styles.intro}>
          <h1 className="t-title-page">Chưa có project nào</h1>
          <p className="t-body">
            App đang chạy nhưng chưa theo dõi project GitHub nào. Thêm project đầu tiên ngay tại đây: kiểm môi trường, dán URL project rồi chọn cột đã đóng. Lần quét đầu chỉ lấy mốc, không báo hay dịch issue cũ.
          </p>
        </header>
        <AddProjectWizard flow="onboarding" step={search.step} url={search.url} onNavigate={onNavigate} />
        {showAlternative ? <ConfigFileAlternative /> : null}
      </div>
    </PageLayout>
  );
}
