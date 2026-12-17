import { Link } from "@tanstack/react-router";
import { IconPlus } from "../../../shared/ui/Icons.tsx";
import { PageMessage, PageMessageMuted } from "../../../shared/ui/PageMessage.tsx";
import { canMemberAddProject, ownersText } from "./member-owners.ts";
import { useMemberOwners } from "./use-member-owners.ts";
import styles from "./NoBoardMessage.module.css";

/**
 * Màn chưa có board (031): member chưa được cấp board nào (hoặc app chưa có project); tự mất khi admin cấp board (poll có sẵn).
 * 118 (UI-2): khi admin đã cho phép ít nhất một owner, thêm câu mời và link "Thêm project" tới `/projects/new`; không thì giữ như 031
 * (không nút, không link). Chỉ member thấy màn này nên luôn đọc danh sách owner.
 */
export function NoBoardMessage() {
  const { owners } = useMemberOwners(true);
  const canAdd = canMemberAddProject(owners);
  const action = canAdd ? (
    <Link to="/projects/new" search={{}} className={styles.add} data-testid="translator-no-board-add">
      <IconPlus />
      Thêm project
    </Link>
  ) : undefined;
  return (
    <PageMessage title="Chưa có board nào" testId="translator-no-board" {...(action !== undefined ? { action } : {})}>
      <p>Tài khoản của bạn chưa được cấp board nào trong Issue Translator. Liên hệ admin để được cấp quyền xem.</p>
      {canAdd && owners !== null ? (
        <p className="t-body">{`Hoặc tự thêm board của ${ownersText(owners)}: admin đã cho phép member thêm board của các owner này. Board bạn thêm chỉ bạn và admin xem được.`}</p>
      ) : null}
      <PageMessageMuted>Khi admin cấp board, issue sẽ tự hiện ở đây.</PageMessageMuted>
    </PageMessage>
  );
}
