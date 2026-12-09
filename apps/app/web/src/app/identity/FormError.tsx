import type { ReactNode } from "react";
import { Notice } from "../../shared/ui/Notice.tsx";
import type { FormError } from "./identity-copy.ts";

interface FormErrorNoticeProps {
  readonly error: FormError;
  readonly testId: string;
  readonly id: string;
  readonly actions?: ReactNode;
}

/** Khối lỗi của form: `Notice variant="error"` (`role="alert"`) với dòng chính và dòng phụ. */
export function FormErrorNotice({ error, testId, id, actions }: FormErrorNoticeProps) {
  return (
    <Notice variant="error" role="alert" testId={testId} id={id} flush>
      <p>{error.message}</p>
      {error.hint !== undefined ? <p className="t-meta">{error.hint}</p> : null}
      {actions}
    </Notice>
  );
}
