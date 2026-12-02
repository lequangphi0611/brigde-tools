import { Shell } from "../components/Shell.tsx";

/** Đường lạ: shell đầy đủ, thanh trên trống, `nav-inbox` không `aria-current`. */
export function NotFoundPage() {
  return (
    <Shell inboxCurrent={false}>
      <div className="notfound">
        <h1 className="t-title-page">Không tìm thấy trang</h1>
        <a className="back-link" href="/">Về Inbox</a>
      </div>
    </Shell>
  );
}
