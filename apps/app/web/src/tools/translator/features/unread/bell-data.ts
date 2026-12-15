import type { BellData, BellStatusLine } from "../../../../shared/router/tool-definition.ts";
import type { UnreadDto, UnreadGitHubDto } from "./api.ts";

/** Câu chuông khi chưa khớp (104, epic; khoá ở e2e). */
export const BELL_UNMATCHED_TEXT = "Chưa khớp GitHub, đang hiện tất cả";
/** Câu trung tính khi đã khớp (104 D-7: chưa lọc; 105 đổi thành "Đang lọc theo …"). */
export const BELL_MATCHED_TEXT = "Đã khớp GitHub: ";

/** Dòng trạng thái GitHub login của chuông (104, D-7): lối sang trang Tài khoản để sửa. */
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
  };
}
