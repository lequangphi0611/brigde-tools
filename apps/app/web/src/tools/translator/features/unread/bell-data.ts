import type { BellData } from "../../../../shared/router/tool-definition.ts";
import type { UnreadDto } from "./api.ts";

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
  };
}
