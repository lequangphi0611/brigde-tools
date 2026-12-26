import { linkParts } from "./link-parts.ts";

/** Tên việc nguyên văn, URL http(s) là link mở tab mới: dùng ở dải, việc hôm trước và khu Ngày mai. */
export function TitleText({ title, linkTestId }: { readonly title: string; readonly linkTestId: string }) {
  return (
    <>
      {linkParts(title).map((part, index) =>
        part.link ? (
          <a key={index} href={part.text} target="_blank" rel="noopener noreferrer" data-testid={linkTestId}>
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
