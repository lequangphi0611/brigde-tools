import { PageMessage, PageMessageMuted } from "../../../shared/ui/PageMessage.tsx";

/** Màn chưa có board (031): member chưa được cấp board nào (hoặc app chưa có project). Không nút, không link; tự mất khi admin cấp board (poll có sẵn). */
export function NoBoardMessage() {
  return (
    <PageMessage title="Chưa có board nào" testId="translator-no-board">
      <p>Tài khoản của bạn chưa được cấp board nào trong Issue Translator. Liên hệ admin để được cấp quyền xem.</p>
      <PageMessageMuted>Khi admin cấp board, issue sẽ tự hiện ở đây.</PageMessageMuted>
    </PageMessage>
  );
}
