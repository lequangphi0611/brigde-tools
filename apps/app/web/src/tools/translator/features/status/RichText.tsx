import { splitCode } from "./status-labels.ts";

/** Chuỗi copy có `mã` giữa hai backtick → đoạn `<code>`; không dùng HTML thô. */
export function RichText({ text }: { readonly text: string }) {
  return (
    <>
      {splitCode(text).map((seg, i) => (seg.code ? <code key={i}>{seg.text}</code> : <span key={i}>{seg.text}</span>))}
    </>
  );
}
