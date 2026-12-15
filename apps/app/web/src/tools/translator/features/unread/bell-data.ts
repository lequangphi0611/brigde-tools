import type { BellData, BellStatusLine } from "../../../../shared/router/tool-definition.ts";
import type { UnreadDto, UnreadGitHubDto } from "./api.ts";

/** Câu chuông khi chưa khớp (104, epic; khoá ở e2e). */
export const BELL_UNMATCHED_TEXT = "Chưa khớp GitHub, đang hiện tất cả";
/** Câu khi đã khớp (105 D-7: chuông lọc theo login; đứng trước login). */
export const BELL_MATCHED_TEXT = "Đang lọc theo ";
/** Câu chuông rỗng khi đã khớp (105 D-7); chưa khớp giữ câu của shell (006b). */
export const BELL_MATCHED_EMPTY_TEXT = "Không có issue liên quan chưa đọc.";

/** Dòng trạng thái GitHub login của chuông (104, D-7; 105 câu "Đang lọc theo"): lối sang trang Tài khoản để sửa. */
export function toBellStatus(github: UnreadGitHubDto): BellStatusLine {
  return github.state === "matched"
    ? { state: "matched", text: BELL_MATCHED_TEXT, login: github.login, link: { to: "/account", label: "Đổi" } }
    : { state: "unmatched", text: BELL_UNMATCHED_TEXT, login: null, link: { to: "/account", label: "Sửa GitHub login" } };
}

/** DTO `GET /api/unread` → dữ liệu chuông cho shell (title Việt, hoặc Nhật khi chưa dịch; link sang trang issue). */
export function toBellData(dto: UnreadDto): BellData {
  return {
    count: dto.count,
    asOf: dto.asOf,
    entries: dto.items.map((i) => ({
      id: i.id,
      to: "/issues/$id",
      params: { id: i.id },
      title: i.titleTranslation ? i.titleTranslation.text : i.titleSource,
      titleLang: i.titleTranslation ? "vi" : "ja",
      projectTitle: i.projectTitle,
      label: i.repo !== null && i.number !== null ? `${i.repo}#${i.number}` : null,
      at: i.at,
    })),
    ...(dto.github !== undefined ? { status: toBellStatus(dto.github) } : {}),
    ...(dto.github?.state === "matched" ? { emptyText: BELL_MATCHED_EMPTY_TEXT } : {}),
  };
}
