import type { LinkProps } from "@tanstack/react-router";
import type { ComponentType } from "react";
import type { Polled } from "../api/polled.ts";

/**
 * Huy hiệu cạnh mục điều hướng. Mặc định là cảnh báo: hiện `count` (số, không chỉ màu). `tone: "neutral"` là dấu trạng thái
 * (không số, icon tạm dừng) với `testId` riêng. `tone: "info"` (120a) là số thông tin, không phải cảnh báo (mục mới, việc còn lại): chỉ `count` trên nền `--nav-border`, không icon.
 * `description` là câu cho trình đọc màn hình.
 */
export interface NavBadge {
  readonly count?: number;
  readonly description: string;
  readonly tone?: "warning" | "neutral" | "info";
  readonly testId?: string;
  /** Việc gấp (234): sidebar vẽ thêm một hàng ở đầu menu dẫn tới mục này, chữ là câu này. */
  readonly urgent?: string;
}

/** Mục điều hướng của một tool trong sidebar. */
export interface ToolNavItem {
  readonly label: string;
  readonly icon: ComponentType;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly testId: string;
  /** Mục được đánh dấu `aria-current="page"` khi URL khớp **chính xác** một trong các route này. */
  readonly activeOn: ReadonlyArray<NonNullable<LinkProps["to"]>>;
  /** Nơi mục đứng trong menu (192): vắng = việc hằng ngày, trong nhóm của tool; `setup` = nhóm "Thiết lập" của từng người; `ops` = nhóm "Vận hành"; `admin` = nhóm "Quản trị". */
  readonly section?: "setup" | "ops" | "admin";
  /** Hook do tool cung cấp (ADR-0017): `null` = không huy hiệu. Sidebar gọi nó ở mục có trường này. */
  readonly useBadge?: () => NavBadge | null;
  /** Trang chỉ admin (061): sidebar bỏ mục với member (hook huy hiệu không mount, không poll); route tương ứng gọi `requireAdminPage`. */
  readonly adminOnly?: true;
}

/** Một mục trong dropdown chuông: tool dựng sẵn link và nhãn, shell chỉ trình bày. */
export interface BellEntry {
  readonly id: string;
  readonly to: NonNullable<LinkProps["to"]>;
  readonly params: Readonly<Record<string, string>>;
  readonly title: string;
  /** `ja`: chưa có bản dịch, title là tiếng Nhật (hiện kèm nhãn JA). */
  readonly titleLang: "vi" | "ja";
  readonly projectTitle: string | null;
  /** Vd. `acme/web#12`. */
  readonly label: string | null;
  /** ISO UTC; shell định dạng bằng `formatTime`. */
  readonly at: string;
  /** Tuỳ chọn (109): lý do chính, tool đã dịch ra chữ; shell vẽ đầu dòng meta (`bell-item-reason`). Vắng thì không vẽ gì. */
  readonly reason?: BellEntryReason;
}

/** Lý do trên một mục chuông (109): `code` là mã của tool (vào `data-reason`), `text` là nhãn hiện ra. */
export interface BellEntryReason {
  readonly code: string;
  readonly text: string;
}

/**
 * Dòng trạng thái trong panel chuông (104, D-7): tool dựng câu, login và lối đi; shell chỉ vẽ, ngay sau hàng đầu (sau
 * "Đánh dấu tất cả đã đọc" theo DOM). `data-testid` là hợp đồng e2e: `bell-github-status` (`data-state`), `bell-github-login`, `bell-github-link`.
 */
export interface BellStatusLine {
  readonly state: "matched" | "unmatched";
  /** Câu đứng trước login (vd. "Đang lọc theo ") hoặc cả câu khi không có login. */
  readonly text: string;
  /** Login hiện kèm câu; `null` = không hiện. */
  readonly login: string | null;
  readonly link: { readonly to: NonNullable<LinkProps["to"]>; readonly label: string };
}

export interface BellData {
  /** Tổng số chưa đọc (có thể lớn hơn `entries.length`). */
  readonly count: number;
  readonly entries: readonly BellEntry[];
  /** Mốc server lúc đọc danh sách; dùng làm `upTo` cho "Đánh dấu tất cả đã đọc". */
  readonly asOf: string;
  /** Tuỳ chọn (104): dòng trạng thái; vắng thì shell không vẽ gì thêm. */
  readonly status?: BellStatusLine;
  /** Tuỳ chọn (105): câu khi rỗng (`bell-empty`); vắng → "Không có issue chưa đọc." của shell (006b). */
  readonly emptyText?: string;
  /** Tuỳ chọn (109): câu phụ khi rỗng (`bell-empty-hint`); vắng → "Issue có bản dịch mới sẽ hiện ở đây." của shell (006b). */
  readonly emptyHint?: string;
}

/**
 * Chuông trên shell (006b, ADR-0017): dữ liệu và lệnh của tool, vẽ ở shell. Hook được gọi ở component riêng của shell.
 * Chuông hiện với mọi người thấy tool (103: read state theo người xem; bỏ `adminOnly` của 031).
 */
export interface ToolBell {
  readonly useBell: () => { readonly value: Polled<BellData>; readonly retry: () => void };
  readonly useMarkAllRead: () => { readonly markAll: (asOf: string) => void; readonly pending: boolean; readonly failed: boolean };
}

/**
 * Khai báo một tool trong shell "Bridge Tools" (ADR-0017). Shell dựng sidebar từ danh sách tool ở `app/tool-registry.ts`;
 * cây route của tool được nối trong `app/router.tsx`. Sidebar lọc theo quyền của người xem bằng `visibleTools` (030).
 */
export interface ToolDefinition {
  readonly id: string;
  readonly name: string;
  readonly icon: ComponentType;
  readonly nav: readonly ToolNavItem[];
  /** Tool chỉ admin thấy (030): tool hệ thống không bao giờ cấp được (058, khu Quản trị), và tool đang ở `ADMIN_ONLY_TOOLS` của backend, chưa cấp được (173f). */
  readonly system?: true;
  /** Tuỳ chọn: chuông chưa đọc trên shell. Chỉ tool hiển thị đầu tiên có trường này được vẽ. */
  readonly bell?: ToolBell;
  /** Tuỳ chọn: phần đầu sidebar, dưới dòng thương hiệu và trên nhóm "Công cụ" (vd. ô project đang xem, 048). Component tự lo dữ liệu và tự trả `null` khi không có gì để hiện. Chỉ tool đầu tiên có trường này được vẽ. */
  readonly sidebarHeader?: ComponentType;
  /**
   * Tuỳ chọn: trang mặc định của `/` cho người không thấy translator (088 D-6) khi khác mục nav đầu tiên (090: "Worklog theo ngày" đứng đầu
   * nhóm nhưng trang mặc định vẫn là Kết nối Jira). Phải là `to` của một mục nav người xem thấy; không thì dùng mục nav hiển thị đầu tiên.
   */
  readonly landing?: NonNullable<LinkProps["to"]>;
  /**
   * Tuỳ chọn (092, ADR-0017 "Bổ sung 092"): banner trong trang của tool. Shell mount component này **một lần** cho **mỗi** tool hiển thị với
   * người xem (đã đăng nhập) có trường này, theo thứ tự registry, ở hàng trên vùng nội dung của mọi trang có sidebar. Component tự lo dữ liệu,
   * tự trả `null` khi không có gì (khi mọi banner trả `null`, DOM và layout của shell không đổi), và được chạy hiệu ứng toàn trang của tool
   * (tiêu đề tab, thông báo trình duyệt).
   */
  readonly banner?: ComponentType;
}
