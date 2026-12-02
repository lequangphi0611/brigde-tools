import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown, MarkdownBoundary } from "./Markdown.tsx";

const html = (text: string): string => renderToStaticMarkup(createElement(Markdown, { text }));

describe("Markdown an toàn (ADR-0014)", () => {
  it("giữ nguyên code block, inline code, link, bảng GFM", () => {
    const out = html("再現手順\n```ts\nconst 値 = \"ログイン\"; // 日本語\n```\n`npm run 起動` [仕様書](https://ghes.example/spec)\n\n|a|b|\n|-|-|\n|1|2|");
    expect(out).toContain('<pre><code class="language-ts">const 値 = &quot;ログイン&quot;; // 日本語\n</code></pre>');
    expect(out).toContain("<code>npm run 起動</code>");
    expect(out).toContain('<a href="https://ghes.example/spec" target="_blank" rel="noopener noreferrer">仕様書</a>');
    expect(out).toContain("<table>");
  });

  it("xuống dòng đơn (\\n, \\r\\n) thành <br> như GitHub; dòng trống vẫn tách đoạn; code block không có <br> (024)", () => {
    expect(html("一行目\n二行目\r\n三行目")).toMatch(/<p>一行目<br\/>\r?\n?二行目<br\/>\r?\n?三行目<\/p>/);
    const out = html("段落1\n\n段落2\n\n```\na\nb\n```");
    expect(out).toContain("<p>段落1</p>");
    expect(out).toContain("<p>段落2</p>");
    expect(out).toContain("<pre><code>a\nb\n</code></pre>");
  });

  it("không chèn <br> sát thẻ HTML khối như <details>/<summary>, vẫn giữ <br> cạnh thẻ nội dòng (024)", () => {
    const details = html("<details>\n<summary>ログ</summary>\n本文1\n本文2\n</details>");
    expect(details).toMatch(/<details>\s*<summary>ログ<\/summary>\s*本文1<br\/>\s*本文2\s*<\/details>/);
    expect(html("前の行\n<b>太字</b>\n後の行")).toMatch(/前の行<br\/>\s*<b>太字<\/b><br\/>\s*後の行/);
  });

  it("bỏ script, on*, comment HTML; link javascript: và tương đối thành chữ", () => {
    const out = html(
      [
        "危険",
        "<script>window.__xss = 1</script>",
        '<img src="x" onerror="window.__xss = 2">',
        "[クリック](javascript:window.__xss=3)",
        '<a href="javascript:window.__xss=4">リンク</a>',
        "[相対](../secret)",
        "<!-- 隠しコメント -->",
        "<details><summary>詳細</summary>中身</details>",
      ].join("\n"),
    );
    expect(out).not.toMatch(/<script|onerror|javascript:|\.\.\/secret|隠しコメント|window\.__xss = 1/);
    expect(out).toContain("<span>クリック</span>");
    expect(out).toContain("<span>相対</span>");
    expect(out).toContain("<details><summary>詳細</summary>中身</details>");
    expect(out).not.toMatch(/<img/);
  });

  it("ảnh http(s) có loading lazy và no-referrer", () => {
    const out = html("![sơ đồ](https://ghes.example/a.png)");
    expect(out).toContain('src="https://ghes.example/a.png"');
    expect(out).toContain('loading="lazy"');
    expect(out).toMatch(/referrerpolicy="no-referrer"/i);
  });

  it("ảnh data: thành chữ alt", () => {
    const out = html("![alt-text](data:image/png;base64,AAA)");
    expect(out).toContain("<span>alt-text</span>");
    expect(out).not.toContain("<img");
  });

  it("style và iframe bị bỏ", () => {
    const out = html('<style>*{display:none}</style><iframe src="https://evil.example"></iframe><b style="color:red">đậm</b>');
    expect(out).not.toMatch(/<style|<iframe|style=/);
    expect(out).toContain("<b>đậm</b>");
  });
});

describe("Khối HTML cần dòng đóng (ADR-0014)", () => {
  it("comment nhiều đoạn không hiện, chữ sau đó hiện", () => {
    const out = html("<!--\nテンプレートの説明です。\n\n消してください\n-->\n本文です");
    expect(out).not.toMatch(/テンプレート|消してください|&lt;|--&gt;/);
    expect(out).toContain("本文です");
  });

  it("comment ngay sau một đoạn không nuốt đoạn đó", () => {
    const out = html("前の行\n<!-- a\n\nb -->\n後の行");
    expect(out).toContain("前の行");
    expect(out).toContain("後の行");
    expect(out).not.toMatch(/&lt;|a\n|b -->/);
  });

  it("comment trong code block và inline code giữ nguyên chữ", () => {
    const out = html("```html\n<!--\nkeep\n\nthis\n-->\n```\n\n`<!-- x -->`");
    expect(out).toContain("&lt;!--\nkeep\n\nthis\n--&gt;");
    expect(out).toContain("<code>&lt;!-- x --&gt;</code>");
  });

  it("comment không đóng thì không nuốt phần còn lại", () => {
    expect(html("<!-- chưa đóng\n\n本文です")).toContain("本文です");
  });

  it("<pre> HTML qua dòng trống giữ thành pre, không bị hiểu thành markdown", () => {
    const out = html("<pre>\n**a**\n\n# b\n</pre>\n後");
    expect(out).toContain("<pre>");
    expect(out).toContain("**a**");
    expect(out).not.toMatch(/<strong>|<h1>/);
    expect(out).toContain("後");
  });

  it("script nhiều đoạn bị bỏ cả nội dung", () => {
    const out = html("<script>\nalert(1)\n\nalert(2)\n</script>\n本文です");
    expect(out).not.toMatch(/alert|<script/);
    expect(out).toContain("本文です");
  });

  it("dòng <img> đứng riêng vẫn không nuốt dòng sau", () => {
    expect(html('<img src="https://x.example/a.png">\n[リンク](https://x.example)')).toContain("<a href");
  });
});

describe("MarkdownBoundary (lỗi render chỉ làm hỏng một khối)", () => {
  // renderToStaticMarkup không chạy error boundary, nên kiểm logic chọn fallback: getDerivedStateFromError + render ở trạng thái lỗi.
  it("lỗi thì hiện văn bản gốc dạng chữ thô, không HTML", () => {
    const text = "<pre>\n**a** <b>x</b>";
    const boundary = new MarkdownBoundary({ text, children: null });
    boundary.state = MarkdownBoundary.getDerivedStateFromError();
    const out = renderToStaticMarkup(boundary.render() as never);
    // Bỏ thuộc tính class (CSS Modules, tên băm) để chỉ so nội dung.
    expect(out.replace(/ class="[^"]*"/, "")).toBe("<pre>&lt;pre&gt;\n**a** &lt;b&gt;x&lt;/b&gt;</pre>");
  });

  it("không lỗi thì render children", () => {
    const boundary = new MarkdownBoundary({ text: "x", children: "ok" });
    expect(boundary.render()).toBe("ok");
  });
});

describe("khối HTML cần dòng đóng: ca biên", () => {
  it("<!--> và <!---> tự đóng cùng dòng", () => {
    expect(html("<!-->\nA **b**")).toContain("<strong>b</strong>");
    expect(html("<!--->\nA **b**")).toContain("<strong>b</strong>");
  });

  it("-- cuối dòng và > đầu dòng sau không phải chuỗi đóng", () => {
    const out = html("<!-- a --\n> **b**\n\nc **d**\n-->\ne **f**");
    expect(out).not.toContain("<strong>b</strong>");
    expect(out).not.toContain("<strong>d</strong>");
    expect(out).toContain("<strong>f</strong>");
  });

  it("<pre> đóng bằng </textarea> như CommonMark", () => {
    const out = html("<pre>\n**a**\n</textarea>\n**b**");
    expect(out).not.toContain("<strong>a</strong>");
    expect(out).toContain("<strong>b</strong>");
  });
});
