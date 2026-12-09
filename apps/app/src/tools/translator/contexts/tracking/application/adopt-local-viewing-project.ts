import type { FirstAdminCreated } from "../../../../../shared/events/identity-events.ts";
import { LOCAL_VIEWER } from "../../../../../shared/viewer.ts";
import type { TrackingRepository } from "./tracking-repository.port.ts";

/**
 * Handler của `FirstAdminCreated` (029, D-9): lựa chọn project đang xem của người xem `local` (trước đăng nhập)
 * chuyển sang admin đầu tiên. Chạy trong transaction của `SetUpFirstAdmin`; chỉ ghi DB. Không có hàng `local`,
 * hoặc admin đã có hàng riêng thì không làm gì.
 */
export class AdoptLocalViewingProject {
  constructor(private readonly repository: Pick<TrackingRepository, "adoptViewingProject">) {}

  handle = (event: FirstAdminCreated): void => {
    this.repository.adoptViewingProject(LOCAL_VIEWER, event.viewerId);
  };
}
