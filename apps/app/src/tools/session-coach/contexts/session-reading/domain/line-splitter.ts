/** Trần một dòng transcript (200 AC-7): dòng dài hơn (thường là ảnh nhúng) bị bỏ, không giữ trong bộ nhớ. */
export const MAX_LINE_BYTES = 32 * 1024 * 1024;

/** `endOffset`: vị trí byte ngay sau dấu xuống dòng, để lần quét sau (205) đọc tiếp từ đó. */
export type SplitLine = { readonly kind: "line"; readonly text: string; readonly endOffset: number } | { readonly kind: "too_long"; readonly endOffset: number };

const NEWLINE = 10;

/** Cắt luồng byte thành dòng ở mức byte, nên ký tự UTF-8 bị chia giữa hai khối vẫn đúng. */
export class LineSplitter {
  private readonly maxBytes: number;
  private readonly decoder = new TextDecoder("utf-8");
  private parts: Uint8Array[] = [];
  private held = 0;
  private overflow = false;
  private offset = 0;

  constructor(maxBytes: number = MAX_LINE_BYTES) {
    this.maxBytes = maxBytes;
  }

  *push(chunk: Uint8Array): Generator<SplitLine> {
    let start = 0;
    for (;;) {
      const at = chunk.indexOf(NEWLINE, start);
      if (at < 0) break;
      this.hold(chunk.subarray(start, at));
      this.offset += at + 1 - start;
      yield this.take();
      start = at + 1;
    }
    this.hold(chunk.subarray(start));
    this.offset += chunk.length - start;
  }

  /** Phần sau dấu xuống dòng cuối cùng; `null` khi file kết thúc trọn dòng. */
  tail(): SplitLine | null {
    return this.held === 0 && !this.overflow ? null : this.take();
  }

  private hold(bytes: Uint8Array): void {
    if (this.overflow || bytes.length === 0) return;
    if (this.held + bytes.length > this.maxBytes) {
      this.overflow = true;
      this.parts = [];
      return;
    }
    // Chép lại: adapter được phép dùng lại bộ đệm cho khối sau.
    this.parts.push(bytes.slice());
    this.held += bytes.length;
  }

  private take(): SplitLine {
    const { parts, held, overflow } = this;
    this.parts = [];
    this.held = 0;
    this.overflow = false;
    if (overflow) return { kind: "too_long", endOffset: this.offset };
    let bytes = parts[0] ?? new Uint8Array(0);
    if (parts.length > 1) {
      bytes = new Uint8Array(held);
      let at = 0;
      for (const p of parts) {
        bytes.set(p, at);
        at += p.length;
      }
    }
    return { kind: "line", text: this.decoder.decode(bytes), endOffset: this.offset };
  }
}
