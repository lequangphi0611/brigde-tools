/**
 * Atlassian Document Format (ADF) của comment worklog Jira Cloud (102 D-7, 113 D-2). ADF chỉ được biết trong `infrastructure/jira-http/**`
 * (luật L17, 102 D-13): domain nhận chữ thuần. Ghi: `adfDocOf` (chữ → ADF). Đọc: `adfPlainTextOf` (ADF → chữ, rồi domain chuẩn hoá bằng
 * `worklogDescriptionOf`). `isRichAdf` (207): lần đọc có làm rơi gì không. Test harness chỉ import từ đây, không tự viết ADF.
 */

/** Node ADF tối thiểu dùng cho comment worklog khi ghi (102 D-7). */
export type AdfInline = { readonly type: "text"; readonly text: string } | { readonly type: "hardBreak" };
export interface AdfDoc {
  readonly type: "doc";
  readonly version: 1;
  readonly content: readonly [{ readonly type: "paragraph"; readonly content: readonly AdfInline[] }];
}

/**
 * Comment ADF từ chuỗi thuần của domain (102 D-7): **một** đoạn; tách theo `\r\n|\r|\n`; trước mỗi dòng trừ dòng đầu một `hardBreak`; dòng
 * không rỗng thêm một `text` (ADF cấm text rỗng). Không node lạ, không mark. Thuần.
 */
export function adfDocOf(text: string): AdfDoc {
  const content: AdfInline[] = [];
  text.split(/\r\n|\r|\n/).forEach((line, i) => {
    if (i > 0) content.push({ type: "hardBreak" });
    if (line !== "") content.push({ type: "text", text: line });
  });
  return { type: "doc", version: 1, content: [{ type: "paragraph", content }] };
}

/** Độ sâu tối đa được đi xuống (gốc `doc` = 0) và số node tối đa được thăm của một tài liệu (113 D-2): quá trần → dừng, dùng chữ đã gom. */
export const ADF_MAX_DEPTH = 32;
export const ADF_MAX_NODES = 5000;

/** Khối chứa khối: chữ của các con nối bằng `\n`, bỏ con không có chữ. */
const BLOCK_CONTAINERS = new Set([
  "doc",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "panel",
  "expand",
  "nestedExpand",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "layoutSection",
  "layoutColumn",
  "mediaSingle",
  "mediaGroup",
]);
/** Khối chữ: nối liền chữ của các con inline. */
const TEXT_BLOCKS = new Set(["paragraph", "heading", "codeBlock"]);
/** Node bị bỏ (không có chữ đáng giữ). */
const DROPPED = new Set(["date", "media", "mediaInline", "rule"]);

type AdfNode = Readonly<Record<string, unknown>>;
const isNode = (v: unknown): v is AdfNode => v !== null && typeof v === "object" && !Array.isArray(v);
const attrOf = (node: AdfNode, name: string): string | null => {
  const attrs = node["attrs"];
  if (!isNode(attrs)) return null;
  const v = attrs[name];
  return typeof v === "string" ? v : null;
};

interface Walk {
  nodes: number;
}

/** Chữ của các con (đã cắt theo trần): `null` = con không có chữ. */
function childTextsOf(node: AdfNode, depth: number, walk: Walk): Array<string | null> {
  const content = node["content"];
  if (!Array.isArray(content)) return [];
  const out: Array<string | null> = [];
  for (const child of content) {
    if (walk.nodes >= ADF_MAX_NODES) break;
    out.push(textOf(child, depth + 1, walk));
  }
  return out;
}

const hasText = (t: string | null): t is string => t !== null && t !== "";

function listTextOf(node: AdfNode, depth: number, walk: Walk, ordered: boolean): string {
  const attrs = node["attrs"];
  const order = isNode(attrs) ? attrs["order"] : undefined;
  let n = typeof order === "number" && Number.isSafeInteger(order) && order >= 0 ? order : 1;
  const lines: string[] = [];
  for (const item of childTextsOf(node, depth, walk)) {
    if (!hasText(item)) continue;
    lines.push(`${ordered ? `${n}. ` : "- "}${item}`);
    n++;
  }
  return lines.join("\n");
}

/** Chữ của một node (113 D-2); `null` = node bị bỏ hoặc vượt trần. */
function textOf(raw: unknown, depth: number, walk: Walk): string | null {
  if (!isNode(raw) || depth > ADF_MAX_DEPTH || walk.nodes >= ADF_MAX_NODES) return null;
  walk.nodes++;
  const type = raw["type"];
  switch (type) {
    case "text":
      return typeof raw["text"] === "string" ? raw["text"] : null;
    case "hardBreak":
      return "\n";
    case "mention":
    case "status":
      return attrOf(raw, "text");
    case "emoji":
      return attrOf(raw, "text") || attrOf(raw, "shortName");
    case "inlineCard":
      return attrOf(raw, "url");
    case "bulletList":
      return listTextOf(raw, depth, walk, false);
    case "orderedList":
      return listTextOf(raw, depth, walk, true);
  }
  if (typeof type === "string" && DROPPED.has(type)) return null;
  if (typeof type === "string" && BLOCK_CONTAINERS.has(type)) return childTextsOf(raw, depth, walk).filter(hasText).join("\n");
  if ((typeof type === "string" && TEXT_BLOCKS.has(type)) || Array.isArray(raw["content"])) {
    return childTextsOf(raw, depth, walk)
      .map((t) => t ?? "")
      .join("");
  }
  return null;
}

/**
 * Chữ thuần của một comment ADF (113 D-2, theo tài liệu công khai của ADF; cần kiểm chứng K2 trên Jira Cloud thật). Gốc phải là object
 * `type: "doc"` có `content` là mảng, khác → `null`. Khối chứa khối: con nối `\n` (bỏ con không chữ); khối chữ (`paragraph`, `heading`,
 * `codeBlock`): con nối liền; `text` → chữ, `hardBreak` → `\n`, `mention`/`status` → `attrs.text`, `emoji` → `attrs.text` rồi
 * `attrs.shortName`, `inlineCard` → `attrs.url`; `date`/`media`/`mediaInline`/`rule` bỏ; mark bỏ, giữ chữ. Mục danh sách có tiền tố `- `
 * hoặc `<n>. ` (`n` từ `attrs.order`, vắng = 1). Node lạ có `content` → chữ của con; còn lại bỏ; `attrs.*` không phải chuỗi → bỏ. Sâu quá
 * `ADF_MAX_DEPTH` hoặc thăm quá `ADF_MAX_NODES` node → dừng, dùng chữ đã gom. Không ném. Chưa chuẩn hoá (việc của domain). Thuần.
 */
export function adfPlainTextOf(raw: unknown): string | null {
  if (!isNode(raw) || raw["type"] !== "doc" || !Array.isArray(raw["content"])) return null;
  return textOf(raw, 0, { nodes: 0 }) ?? "";
}

/**
 * Bản thô của một worklog Cloud với `comment` (ADF) đã thay bằng chữ của `adfPlainTextOf` (113 D-2), để đưa vào `cloudWorklogOf`. Dùng
 * chung cho adapter và fake (cùng đường đọc). Không phải object → giữ nguyên (`cloudWorklogOf` trả `null`). Thuần.
 */
export function withPlainTextComment(raw: unknown): unknown {
  if (!isNode(raw)) return raw;
  return { ...raw, comment: adfPlainTextOf(raw["comment"]) };
}

/** Khoá `attrs` Jira tự thêm, không phải nội dung người dùng viết. */
const PLAIN_ATTRS: Readonly<Record<string, readonly string[]>> = { paragraph: ["localId"], text: ["localId"], hardBreak: ["localId", "text"] };

const isPlainNode = (raw: unknown, type: string): raw is AdfNode => {
  if (!isNode(raw) || raw["type"] !== type) return false;
  const { attrs, marks } = raw as { attrs?: unknown; marks?: unknown };
  if (marks !== undefined && !(Array.isArray(marks) && marks.length === 0)) return false;
  return attrs === undefined || attrs === null || (isNode(attrs) && Object.keys(attrs).every((k) => PLAIN_ATTRS[type]?.includes(k)));
};

/**
 * Comment ADF có thứ mà `adfPlainTextOf` bỏ hoặc làm phẳng (207): ảnh, ngày, thẻ link, định dạng, danh sách, khối lạ… Chỉ các đoạn gồm chữ trơn và xuống dòng,
 * như `adfDocOf` ghi, mới là `false`. Không phải object (Server trả chuỗi, hoặc không có comment) → `false`. Thuần.
 */
export function isRichAdf(raw: unknown): boolean {
  if (!isNode(raw)) return false;
  const blocks = raw["content"];
  if (raw["type"] !== "doc" || !Array.isArray(blocks)) return true;
  return !blocks.every((block) => {
    if (!isPlainNode(block, "paragraph")) return false;
    const inlines = block["content"];
    return inlines === undefined || (Array.isArray(inlines) && inlines.every((n) => isPlainNode(n, "text") || isPlainNode(n, "hardBreak")));
  });
}
