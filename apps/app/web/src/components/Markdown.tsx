import type { ComponentProps } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
type PluggableList = NonNullable<ComponentProps<typeof ReactMarkdown>["remarkPlugins"]>;

/**
 * Renderer markdown an toàn cho body/comment (ADR-0014): GFM + HTML thô qua `rehype-raw`, rồi `rehype-sanitize`
 * (danh sách cho phép theo schema GitHub, bỏ script, style, iframe, thuộc tính on..., comment HTML). Không dùng `dangerouslySetInnerHTML`.
 * Chỉ `http(s):`/`mailto:` cho href, chỉ `http(s):` cho src; còn lại (kể cả URL tương đối) thành chữ thường.
 */
const schema = {
  ...defaultSchema,
  protocols: { ...defaultSchema.protocols, href: ["http", "https", "mailto"], src: ["http", "https"] },
};

/**
 * Tắt `htmlFlow` của micromark: HTML trong markdown luôn là HTML nội dòng (như văn bản), nên một dòng `<img ...>` hay `<script>`
 * không nuốt các dòng markdown phía sau cho tới dòng trống (khối HTML kiểu CommonMark loại 7). Sau đó `rehype-raw` + `rehype-sanitize`
 * vẫn lọc như thường. Ghi nhận ở ADR-0014.
 */
const remarkNoHtmlFlow = function (this: { data(): Record<string, unknown> }): void {
  const data = this.data() as { micromarkExtensions?: unknown[] };
  (data.micromarkExtensions ??= []).push({ disable: { null: ["htmlFlow"] } });
} as unknown as PluggableList[number];

const SAFE_HREF = /^(?:https?:|mailto:)/i;
const SAFE_SRC = /^https?:/i;

const components: ComponentProps<typeof ReactMarkdown>["components"] = {
  a({ href, children }) {
    if (typeof href !== "string" || !SAFE_HREF.test(href)) return <span>{children}</span>;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  img({ src, alt }) {
    if (typeof src !== "string" || !SAFE_SRC.test(src)) return alt ? <span>{alt}</span> : null;
    return <img src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" />;
  },
};

export function Markdown({ text }: { readonly text: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkNoHtmlFlow]} rehypePlugins={[rehypeRaw, [rehypeSanitize, schema]]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
