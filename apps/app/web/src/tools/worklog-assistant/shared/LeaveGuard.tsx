import { LeaveGuard as SharedLeaveGuard, type LeaveGuardTestIds, type LeaveGuardText } from "../../../shared/ui/LeaveGuard.tsx";

const TEXT: LeaveGuardText = {
  title: "Rời trang khi chưa lưu?",
  body: "Thay đổi trên trang này chưa được lưu và sẽ mất. Không lấy lại được.",
  leave: "Rời trang, bỏ thay đổi",
  stay: "Ở lại",
};

const TEST_IDS: LeaveGuardTestIds = { dialog: "worklog-leave-dialog", confirm: "worklog-leave-dialog-confirm", stay: "worklog-leave-dialog-stay" };

/** Hỏi trước khi rời của Worklog (190 B2): `shared/ui/LeaveGuard` với chữ và testid của tool. */
export function LeaveGuard({ dirty, trySave }: { readonly dirty: boolean; readonly trySave?: () => Promise<boolean> }) {
  return <SharedLeaveGuard dirty={dirty} trySave={trySave} text={TEXT} testIds={TEST_IDS} />;
}
