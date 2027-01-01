import { IconCheck } from "../../shared/ui/Icons.tsx";
import ops from "./Operations.module.css";

/** Dòng "đã báo" (234): dấu tích trang trí trước chữ. */
export function ToldLine({ text, testId }: { readonly text: string; readonly testId: string }) {
  return (
    <p className={`${ops.told} t-meta`} data-testid={testId}>
      <IconCheck />
      <span>{text}</span>
    </p>
  );
}
