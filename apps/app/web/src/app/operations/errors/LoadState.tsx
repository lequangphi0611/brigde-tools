import { Button } from "../../../shared/ui/Button.tsx";
import { Notice } from "../../../shared/ui/Notice.tsx";
import { errorsCopy as copy } from "./errors-copy.ts";

/** Đang tải hoặc tải lỗi của trang Lỗi và trang Tốc độ (cùng câu chữ); `testId` là tiền tố (`errors`, `person-errors`, `speed`). */
export function LoadState({ testId, failed, onRetry }: { readonly testId: string; readonly failed: boolean; readonly onRetry: () => void }) {
  return failed ? (
    <Notice variant="error" role="alert" flush testId={`${testId}-error`} title={copy.errorTitle} actions={<Button data-testid={`${testId}-retry`} onClick={onRetry}>{copy.retry}</Button>}>
      <p>{copy.errorBody}</p>
    </Notice>
  ) : (
    <p className="t-meta" role="status" aria-busy="true" data-testid={`${testId}-loading`}>
      {copy.loading}
    </p>
  );
}
