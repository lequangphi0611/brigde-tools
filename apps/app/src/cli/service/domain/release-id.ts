/** Id release = giờ cài UTC `YYYYMMDD-HHmmss` (ADR-0026); trùng tên thư mục `releases\<id>` và `build-info.version`. */
export const RELEASE_ID_PATTERN = /^\d{8}-\d{6}$/;

export function releaseId(nowIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(nowIso);
  if (!m) throw new Error("nowIso không phải ISO UTC");
  return `${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}${m[6]}`;
}

export type CurrentRelease =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly code: "current_missing" | "release_invalid" };

/** `text` = nội dung `current.txt` (null = không có file). Bỏ BOM, lấy dòng đầu đã trim; id lạ (kể cả `..\x`) bị từ chối. */
export function parseCurrentRelease(text: string | null): CurrentRelease {
  if (text === null) return { ok: false, code: "current_missing" };
  const first = (text.replace(/^﻿/, "").split(/\r?\n/)[0] ?? "").trim();
  return RELEASE_ID_PATTERN.test(first) ? { ok: true, id: first } : { ok: false, code: "release_invalid" };
}
