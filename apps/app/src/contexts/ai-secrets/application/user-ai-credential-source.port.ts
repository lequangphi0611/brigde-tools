import type { AiKeySource, SharedKeyFeatureId, UserCredentialUnavailable } from "../domain/secret-state.ts";
import type { ResolvedAiCredential } from "./ai-credential-source.port.ts";

/**
 * (114, ADR-0052) Kết quả của `resolveForUser`: thành công mang thêm nguồn key; tập lý do thất bại như 073, (115) thêm `shared_key_off`
 * (tính năng ngoài phạm vi key chung và người dùng chưa có key riêng).
 */
export type ResolveUserCredentialResult =
  | { readonly ok: true; readonly credential: ResolvedAiCredential; readonly keySource: AiKeySource }
  | { readonly ok: false; readonly reason: UserCredentialUnavailable };

/**
 * (073, D-5) Port giải credential AI theo người dùng, cho tool khác (worklog 095/101) và pool (076) qua composition root.
 * Nhận `userId` số (không nhận chuỗi chủ key hay `ViewerId` thô), không có tham số nào chọn được chủ key: (114, ADR-0052) chỉ
 * luật key chung bên trong quyết định: key cá nhân của đúng `user:<userId>` nếu `set`; `not_set` → key của app (key chung)
 * nếu dùng được; không bao giờ key của người khác; không đọc provider AI của app (071). Base URL luôn của app. Đồng bộ; đọc DB +
 * mở mỗi lần gọi (không cache: thay/xoá key có hiệu lực ở lần gọi kế tiếp). Không log, không ném cho ca dự kiến.
 * (115, D-3) `feature` = mã tính năng đang gọi trong danh mục key chung (bắt buộc): chỉ THU HẸP (tính năng tắt + key riêng `not_set` →
 * `shared_key_off`, key của app không được mở), không chọn được chủ key; mã ngoài danh mục → ném (lỗi lập trình, mã là hằng).
 */
export interface UserAiCredentialSource {
  resolveForUser(userId: number, feature: SharedKeyFeatureId): ResolveUserCredentialResult;
}
