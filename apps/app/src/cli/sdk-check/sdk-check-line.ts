/** Dòng output: `sdk-check <tên> <OK|FAIL|WARN|INFO> k=v …`. Giá trị chỉ là mã, enum, số, phiên bản, tên biến, băm. */

export type LineStatus = "OK" | "FAIL" | "WARN" | "INFO";
export type FieldValue = string | number | readonly string[] | null | undefined;

/** Lưới an toàn cuối: ký tự ngoài tập an toàn thành `_`; danh sách rỗng là `none`; null/undefined bị bỏ. */
function render(v: FieldValue): string {
  const s = Array.isArray(v) ? (v.length === 0 ? "none" : v.join(",")) : String(v);
  return s.replace(/[^A-Za-z0-9._:/,+-]/g, "_");
}

function fields(f: ReadonlyArray<readonly [string, FieldValue]>): string[] {
  return f.filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k}=${render(v)}`);
}

export function statusLine(name: string, status: LineStatus, f: ReadonlyArray<readonly [string, FieldValue]> = []): string {
  return ["sdk-check", name, status, ...fields(f)].join(" ");
}

export function resultLine(f: ReadonlyArray<readonly [string, FieldValue]>): string {
  return ["sdk-check", "RESULT", ...fields(f)].join(" ");
}

/** Dòng lỗi kết thúc sớm: `sdk-check FAIL <mã>`. */
export function failLine(code: string): string {
  return `sdk-check FAIL ${render(code)}`;
}
