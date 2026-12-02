import { Component, memo, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { htmlBlockExtension } from "./markdown-html-blocks.ts";
import styles from "./Markdown.module.css";
type PluggableList = NonNullable<ComponentProps<typeof ReactMarkdown>["remarkPlugins"]>;

/**
 * Renderer markdown an toàn cho body/comment (ADR-0014): GFM, xuống dòng đơn thành `<br>` như GitHub (`remark-breaks`, 024), HTML thô qua `rehype-raw`, rồi `rehype-sanitize`
 * (danh sách cho phép theo schema GitHub, bỏ script, style, iframe, thuộc tính on..., comment HTML). Không dùng `dangerouslySetInnerHTML`.
 * Chỉ `http(s):`/`mailto:` cho href, chỉ `http(s):` cho src; còn lại (kể cả URL tương đối) thành chữ thường.
 */
const schema = {
  ...defaultSchema,
  protocols: { ...defaultSchema.protocols, href: ["http", "https", "mailto"], src: ["http", "https"] },
};

/**
 * Tắt `htmlFlow` của micromark: HTML trong markdown mặc định là HTML nội dòng, nên một dòng `<img ...>` không nuốt các dòng markdown
 * phía sau cho tới dòng trống (khối HTML loại 7). Thêm lại chỉ khối cần dòng đóng (comment, `<pre>`, `<script>`...) ở
 * `markdown-html-blocks.ts` để chúng vượt được dòng trống. `rehype-raw` + `rehype-sanitize` vẫn lọc. Ghi nhận ở ADR-0014.
 */
const remarkNoHtmlFlow = function (this: { data(): Record<string, unknown> }): void {
  const data = this.data() as { micromarkExtensions?: unknown[] };
  (data.micromarkExtensions ??= []).push({ disable: { null: ["htmlFlow"] } }, htmlBlockExtension);
} as unknown as PluggableList[number];

/** Tên thẻ của khối HTML loại 6 theo CommonMark (GitHub coi là khối, không chèn `<br>` quanh chúng). */
const BLOCK_TAG =
  /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[\s/>])/i;

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
}

const isBlockHtml = (n: MdNode | undefined): boolean => n?.type === "html" && BLOCK_TAG.test(n.value ?? "");

/**
 * Chạy sau `remark-breaks` (024): vì `htmlFlow` đã tắt, `<details>`/`<summary>`... là HTML nội dòng trong đoạn văn, nên
 * xuống dòng sát chúng cũng thành `<br>` (thừa dòng trống khi mở details). Bỏ `break` nằm ngay trước/sau thẻ khối;
 * `break` cạnh thẻ nội dòng (`<b>`, `<img>`) giữ nguyên như GitHub.
 */
const remarkNoBreakBesideBlockHtml = function (): (tree: MdNode) => void {
  const walk = (node: MdNode): void => {
    const kids = node.children;
    if (!kids) return;
    node.children = kids.filter((k, i) => !(k.type === "break" && (isBlockHtml(kids[i - 1]) || isBlockHtml(kids[i + 1]))));
    node.children.forEach(walk);
  };
  return walk;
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

/** Fallback khi render markdown lỗi: văn bản gốc dạng chữ thô (text node, không HTML). `lang` do phần tử cha (cột) giữ. */
export function RawTextFallback({ text }: { readonly text: string }) {
  return <pre className={styles.fallback}>{text}</pre>;
}

interface BoundaryProps {
  readonly text: string;
  readonly children: ReactNode;
}

/**
 * Error boundary cho từng lần render markdown: nội dung bệnh lý (vd. `<pre>` không đóng hàng trăm dòng làm
 * `Maximum call stack size exceeded`) chỉ làm hỏng khối đó, trang và các khối khác vẫn chạy.
 * Người dùng `key={text}` để tự reset khi `text` đổi.
 */
export class MarkdownBoundary extends Component<BoundaryProps, { hasError: boolean }> {
  override state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  override render(): ReactNode {
    return this.state.hasError ? <RawTextFallback text={this.props.text} /> : this.props.children;
  }
}

/** `memo` theo `text`: poll 3 giây không parse lại markdown khi nội dung không đổi. */
export const Markdown = memo(function Markdown({ text }: { readonly text: string }) {
  return (
    <MarkdownBoundary key={text} text={text}>
      <div className={styles.md}>
        <ReactMarkdown remarkPlugins={[remarkGfm, remarkBreaks, remarkNoBreakBesideBlockHtml, remarkNoHtmlFlow]} rehypePlugins={[rehypeRaw, [rehypeSanitize, schema]]} components={components}>
          {text}
        </ReactMarkdown>
      </div>
    </MarkdownBoundary>
  );
});
