import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import type { FieldError } from "./rules-logic.ts";
import styles from "./FieldErrors.module.css";

interface FieldErrorsProps {
  readonly errors: readonly FieldError[];
  /** Tiền tố `id` của câu lỗi: ô trỏ tới bằng `aria-describedby` (`errorElementId`). */
  readonly idBase: string;
}

/** `id` của câu lỗi `e` (để ô ghép vào `aria-describedby`). */
export const errorElementId = (idBase: string, e: FieldError): string => `${idBase}-err-${e.id}`;

/** Câu lỗi dưới một ô (093 UI): mỗi lỗi một dòng, giữ thứ tự server (lỗi theo phần tử của `textarea` theo thứ tự dòng). */
export function FieldErrors({ errors, idBase }: FieldErrorsProps) {
  if (errors.length === 0) return null;
  return (
    <>
      {errors.map((e) => (
        <p key={e.id} id={errorElementId(idBase, e)} className={`${styles.error} t-meta`} data-testid="worklog-rules-field-error" data-path={e.path} data-code={e.code}>
          <IconWarn size={14} />
          <span>{e.text}</span>
        </p>
      ))}
    </>
  );
}
