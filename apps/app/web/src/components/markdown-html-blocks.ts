/**
 * Construct flow nhỏ của micromark thay cho `htmlFlow` (đã tắt, ADR-0014): chỉ nhận khối HTML "cần dòng đóng" của CommonMark
 * (loại 1 và 2): comment `<!--` … `-->` và `<pre|script|style|textarea>` … `</…>`. Khối kéo dài qua dòng trống tới khi gặp
 * chuỗi đóng, và gồm nốt phần còn lại của dòng đóng. Không có chuỗi đóng thì không nhận (rơi về HTML nội dòng).
 * Token dùng tên `htmlFlow`/`htmlFlowData` nên mdast-util-from-markdown biến thành nút `html`, rồi `rehype-raw` + `rehype-sanitize` lọc.
 * Chỉ nhận khi `<` ở cột 0 (thụt 1–3 khoảng trắng CommonMark vẫn nhận khối, construct này chưa hỗ trợ; 4 khoảng trắng là indented code).
 */
type Code = number | null;
interface Effects {
  enter(type: string): unknown;
  exit(type: string): unknown;
  consume(code: Code): void;
}
type State = (code: Code) => State | undefined;

const RAW_TEXT_TAGS = new Set(["pre", "script", "style", "textarea"]);
const CLOSE_RAW = /<\/(?:pre|script|style|textarea)>$/;
const LT = 60;
const BANG = 33;
const DASH = 45;
const isEol = (c: Code): boolean => c !== null && c < -2;
const isLetter = (c: Code): boolean => c !== null && ((c >= 65 && c <= 90) || (c >= 97 && c <= 122));
const isNameEnd = (c: Code): boolean => c === null || isEol(c) || c === 32 || c === -2 || c === -1 || c === 62;

function tokenizeHtmlBlock(effects: Effects, ok: State, nok: State): State {
  let head = "";
  let comment = true;
  let tail = "";
  let closed = false;
  let inData = false;

  const start: State = (code) => {
    if (code !== LT) return nok(code);
    effects.enter("htmlFlow");
    effects.enter("htmlFlowData");
    inData = true;
    effects.consume(code);
    head = "<";
    return opening;
  };

  const opening: State = (code) => {
    if (head === "<" && code === BANG) {
      effects.consume(code);
      head = "<!";
      return opening;
    }
    if (head === "<!" && code === DASH) {
      effects.consume(code);
      head = "<!-";
      return opening;
    }
    if (head === "<!-" && code === DASH) {
      effects.consume(code);
      comment = true;
      tail = "--"; // `<!-->` và `<!--->` tự đóng cùng dòng (CommonMark)
      return body;
    }
    if (head.length >= 1 && head[0] === "<" && /^<[a-z]*$/i.test(head) && isLetter(code)) {
      effects.consume(code);
      head += String.fromCharCode(code as number);
      return opening;
    }
    if (/^<[a-z]+$/i.test(head) && isNameEnd(code) && RAW_TEXT_TAGS.has(head.slice(1).toLowerCase())) {
      comment = false;
      return body(code);
    }
    return nok(code);
  };

  const body: State = (code) => {
    if (code === null) return closed ? finish(code) : nok(code);
    if (isEol(code)) {
      if (closed) return finish(code);
      tail = ""; // chuỗi đóng không vắt qua dòng
      if (inData) effects.exit("htmlFlowData");
      inData = false;
      effects.enter("lineEnding");
      effects.consume(code);
      effects.exit("lineEnding");
      return body;
    }
    if (!inData) {
      effects.enter("htmlFlowData");
      inData = true;
    }
    effects.consume(code);
    if (!closed) {
      tail = (tail + (code >= 0 ? String.fromCodePoint(code) : " ")).slice(-11).toLowerCase();
      if (comment ? tail.endsWith("-->") : CLOSE_RAW.test(tail)) closed = true;
    }
    return body;
  };

  const finish: State = (code) => {
    if (inData) effects.exit("htmlFlowData");
    effects.exit("htmlFlow");
    return ok(code);
  };

  return start;
}

export const htmlBlockConstruct = { name: "htmlBlockWithEnd", tokenize: tokenizeHtmlBlock, concrete: true };
export const htmlBlockExtension = { flow: { [LT]: htmlBlockConstruct } };
