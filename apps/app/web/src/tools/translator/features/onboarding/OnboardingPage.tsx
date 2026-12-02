import { Link } from "@tanstack/react-router";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { PageLayout } from "../../../../shared/ui/PageLayout.tsx";
import { useConfigFile } from "./use-onboarding.ts";
import styles from "./OnboardingPage.module.css";

const CONFIG_SAMPLE = `{
  "project": {
    "owner": "<tên org hoặc user>",
    "ownerType": "org",
    "number": <số project>,
    "statusField": "Status",
    "closedStatuses": ["<tên cột đã đóng>"]
  }
}`;

const KEYS: readonly (readonly [string, string])[] = [
  ["owner", "Tên org hoặc user sở hữu project, lấy trong URL project: …/orgs/<owner>/projects/<number>."],
  ["ownerType", "org nếu URL có /orgs/, user nếu URL có /users/."],
  ["number", "Số project trong URL, viết dạng số, không có ngoặc kép."],
  ["statusField", "Tên trường trạng thái trên board. Bỏ trống thì là Status."],
  ["closedStatuses", "Tên các cột coi là đã đóng. Không có thì để []."],
];

/** Màn "Chưa có project nào" (022): hướng dẫn thêm khối `project` vào config.json. Thanh trên để trống để chỉ có một h1. */
export function OnboardingPage() {
  const configFile = useConfigFile();
  return (
    <PageLayout data-testid="onboarding-page">
      <div className={styles.body}>
        <header className={styles.intro}>
          <h1 className="t-title-page">Chưa có project nào</h1>
          <p className="t-body">
            App đang chạy nhưng chưa theo dõi project GitHub nào, nên chưa quét board và chưa dịch issue mới. Thêm project vào file cấu hình theo ba bước dưới đây.
          </p>
        </header>
        <ol className={styles.steps} aria-label="Các bước thêm project">
          <li className={styles.step}>
            <span className={styles.num} aria-hidden="true">1</span>
            <div className={styles.stepBody}>
              <h2 className="t-body-strong">Mở file cấu hình</h2>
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
              <h2 className="t-body-strong">Thêm khối <code className="t-code">project</code></h2>
              <p className="t-body">
                Thêm khoá <code className="t-code">project</code> vào object ngoài cùng của file, giữ nguyên các khoá đang có. Nếu file đang là <code className="t-code">{"{}"}</code>, có thể thay cả file bằng mẫu này. Thay phần trong <code className="t-code">{"< >"}</code> bằng thông tin project của bạn:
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
              <h2 className="t-body-strong">Khởi động lại app</h2>
              <p className="t-body">App chỉ đọc cấu hình lúc khởi động. Tắt app (Ctrl+C trong cửa sổ đang chạy app) rồi chạy lại:</p>
              <pre className={`${styles.pre} t-code`}>pnpm start</pre>
              <p className="t-body">Khi app chạy lại, bấm “Inbox” hoặc tải lại trang này.</p>
              <p className={`${styles.muted} t-meta`}>
                Nếu cửa sổ in <code className="t-code">[startup] FAIL config_invalid field=…</code>, sửa đúng trường được nêu rồi chạy lại.
              </p>
            </div>
          </li>
        </ol>
        <Notice role="note" title="Kiểm tra môi trường">
          <p className="t-body">
            Trang Tình trạng cho biết <code className="t-code">gh</code> đã đăng nhập và Claude CLI chạy được hay chưa. Kiểm được ngay, không cần project.
          </p>
          <Link to="/status" data-testid="onboarding-status-link">Kiểm tra gh và Claude CLI</Link>
        </Notice>
        <p className={`${styles.muted} t-meta`}>Bản sau sẽ có màn thêm project ngay trong app, không cần sửa file.</p>
      </div>
    </PageLayout>
  );
}
