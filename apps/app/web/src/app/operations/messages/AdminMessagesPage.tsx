import { useRef } from "react";
import { LeaveGuard } from "../../../shared/ui/LeaveGuard.tsx";
import { PageLayout, TopbarTitle } from "../../../shared/ui/PageLayout.tsx";
import { ComposeForm } from "./ComposeForm.tsx";
import { isDirty } from "./compose-logic.ts";
import { composeCopy, leaveTestIds, leaveText } from "./message-copy.ts";
import { SentSection } from "./SentSection.tsx";
import { useCompose } from "./use-compose.ts";
import styles from "./AdminMessagesPage.module.css";

/** `/admin/messages` (223, 233): soạn tin, và tin đã gửi của mọi admin. */
export function AdminMessagesPage() {
  const compose = useCompose();
  const sentHeading = useRef<HTMLHeadingElement>(null);
  return (
    <PageLayout topbar={<TopbarTitle>{composeCopy.title}</TopbarTitle>} data-testid="admin-messages-page">
      <div className={styles.page}>
        <ComposeForm compose={compose} onCheckSent={() => sentHeading.current?.focus()} />
        <SentSection headingRef={sentHeading} sendable={compose.audiences.data?.people ?? []} onCorrect={compose.correct} />
      </div>
      <LeaveGuard dirty={isDirty(compose.draft)} text={leaveText} testIds={leaveTestIds} />
    </PageLayout>
  );
}
