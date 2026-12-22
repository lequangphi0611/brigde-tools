/**
 * Bảng nhãn theo mã tính năng của danh mục key chung (115 UI-1, UI-3; server: `SHARED_KEY_FEATURES` ở `server/tool-catalog.ts`).
 * Dùng chung cho khối "Phạm vi key chung" trên Cài đặt AI và dòng "key chung không dùng cho …" trên trang Key AI.
 * Mã chưa có nhãn ở web (server đã thêm mà web chưa biết): hiện chính mã. 116 thêm `member-translate` (UI-3).
 */
const LABELS: Readonly<Record<string, string>> = {
  worklog: "Worklog Assistant",
  "member-translate": "Issue Translator (Dịch ngay của thành viên)",
};

export interface SharedKeyFeatureLabel {
  readonly text: string;
  /** `false` = mã lạ, `text` là chính mã (Cài đặt AI hiện chữ đơn cách). */
  readonly known: boolean;
}

export function sharedKeyFeatureLabel(feature: string): SharedKeyFeatureLabel {
  const text = Object.hasOwn(LABELS, feature) ? LABELS[feature] : undefined;
  return text !== undefined ? { text, known: true } : { text: feature, known: false };
}
