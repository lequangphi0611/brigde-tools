import type { ReactNode, RefObject } from "react";
import styles from "./StepHeading.module.css";

/** Id của h2 bước hiện tại: `section` của wizard trỏ `aria-labelledby` vào đây. */
export const STEP_TITLE_ID = "wizard-step-title";

interface StepHeadingProps {
  /** Đổi bước thì wizard focus h2 mới (`tabIndex=-1`). */
  readonly titleRef: RefObject<HTMLHeadingElement>;
  readonly children: ReactNode;
}

export function StepHeading({ titleRef, children }: StepHeadingProps) {
  return (
    <h2 id={STEP_TITLE_ID} ref={titleRef} tabIndex={-1} className={`${styles.title} t-title-section`}>
      {children}
    </h2>
  );
}
