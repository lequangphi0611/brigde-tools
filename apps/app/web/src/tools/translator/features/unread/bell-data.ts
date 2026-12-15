import type { BellData, BellEntryReason, BellStatusLine } from "../../../../shared/router/tool-definition.ts";
import type { UnreadDto, UnreadGitHubDto } from "./api.ts";

/** Câu chuông khi chưa khớp (104, epic; khoá ở e2e). */
export const BELL_UNMATCHED_TEXT = "Chưa khớp GitHub, đang hiện tất cả";
/** Câu khi đã khớp (105 D-7: chuông lọc theo login; đứng trước login). */
export const BELL_MATCHED_TEXT = "Đang lọc theo ";
/** Câu chuông rỗng khi đã khớp (105 D-7); chưa khớp giữ câu của shell (006b). */
export const BELL_MATCHED_EMPTY_TEXT = "Không có issue liên quan chưa đọc.";

/** Câu phụ khi chuông rỗng và đã khớp (109 D-6; khoá ở e2e); chưa khớp giữ câu của shell. Gồm Quan tâm (106). */
export const BELL_MATCHED_EMPTY_HINT = "Issue assign cho bạn, có @bạn, có comment của bạn hoặc bạn đang quan tâm sẽ hiện ở đây.";

/** Nhãn lý do liên quan trên mục chuông (109 D-4; ba nhãn đầu khoá ở e2e). `interested` đặt sẵn cho 106. */
export const RELEVANCE_REASON_LABELS: Readonly<Record<string, string>> = {
  assigned: "Được assign",
  mentioned: "Mention bạn",
  commented: "Bạn đã comment",
  interested: "Bạn đang quan tâm",
};

/** Lý do chính để vẽ: mã đầu tiên (server đã xếp theo thứ tự ưu tiên) có nhãn; không có thì `null` (mã lạ bị bỏ qua). */
export function bellReasonOf(reasons: readonly string[] | null | undefined): BellEntryReason | null {
  for (const code of reasons ?? []) {
    const text = Object.hasOwn(RELEVANCE_REASON_LABELS, code) ? RELEVANCE_REASON_LABELS[code] : undefined;
    if (text !== undefined) return { code, text };
  }
  return null;
}

/** Dòng trạng thái GitHub login của chuông (104, D-7; 105 câu "Đang lọc theo"): lối sang trang Tài khoản để sửa. */
export function toBellStatus(github: UnreadGitHubDto): BellStatusLine {
  return github.state === "matched"
    ? { state: "matched", text: BELL_MATCHED_TEXT, login: github.login, link: { to: "/account", label: "Đổi" } }
    : { state: "unmatched", text: BELL_UNMATCHED_TEXT, login: null, link: { to: "/account", label: "Sửa GitHub login" } };
}

/** DTO `GET /api/unread` → dữ liệu chuông cho shell (title Việt, hoặc Nhật khi chưa dịch; link sang trang issue; lý do chính, 109). */
export function toBellData(dto: UnreadDto): BellData {
  return {
    count: dto.count,
    asOf: dto.asOf,
    entries: dto.items.map((i) => {
      const reason = bellReasonOf(i.reasons);
      return {
        id: i.id,
        to: "/issues/$id",
        params: { id: i.id },
        title: i.titleTranslation ? i.titleTranslation.text : i.titleSource,
        titleLang: i.titleTranslation ? "vi" : "ja",
        projectTitle: i.projectTitle,
        label: i.repo !== null && i.number !== null ? `${i.repo}#${i.number}` : null,
        at: i.at,
        ...(reason !== null ? { reason } : {}),
      };
    }),
    ...(dto.github !== undefined ? { status: toBellStatus(dto.github) } : {}),
    ...(dto.github?.state === "matched" ? { emptyText: BELL_MATCHED_EMPTY_TEXT, emptyHint: BELL_MATCHED_EMPTY_HINT } : {}),
  };
}
