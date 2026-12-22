import { hintSegments } from "./error-hint.ts";

/** Chữ có đoạn `mã` giữa hai backtick → `<code>`; không dùng HTML thô. */
export function HintText({ text }: { readonly text: string }) {
  return (
    <>
      {hintSegments(text).map((seg, i) => (seg.code ? <code key={i}>{seg.text}</code> : <span key={i}>{seg.text}</span>))}
    </>
  );
}
